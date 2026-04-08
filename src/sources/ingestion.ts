import { createHash, randomUUID } from "node:crypto";
import { PRISM_USER_ID, GOOGLE_API_KEY } from "../config.js";
import { getStorage } from "../storage/index.js";
import { toKeywordArray } from "../utils/keywordExtractor.js";
import { getLLMProvider } from "../utils/llm/factory.js";
import { debugLog } from "../utils/logger.js";
import {
  claimBridgeRequests,
  getBridgeRequest,
  getBridgeResult,
  getProfileSourceStatus,
  getSourceIndexRecord,
  getSourceStatus,
  listAllSourceIndexRecordsByLedgerIds,
  listBridgeRequests,
  listAllSourceIndexRecords,
  listSourceIndexRecords,
  listSourceIndexRecordsByLedgerIds,
  resolveSourceConfig,
  saveBridgeRequest,
  saveBridgeResult,
  saveSourceIndexRecord,
  saveSourceStatus,
} from "./config.js";
import {
  buildDiscoveredItemsFromPayload,
  buildNormalizedSourceDocument,
  isSourceEnabled,
  parsePayload,
  renderTemplate,
  sourceKindForConfig,
} from "./declarative.js";
import { resolveSourceAdapter } from "./adapters.js";
import type {
  BridgeRequestRecord,
  BridgeResultRecord,
  NormalizedSourceDocument,
  RegisteredSourceConfig,
  SourceCheckpoint,
  SourceIndexRecord,
  SourceIngestResult,
  SourceKind,
  SourcePayloadFormat,
  SourcePreviewResult,
  SourceStatusRecord,
} from "./types.js";

function hashDocument(document: NormalizedSourceDocument): string {
  return createHash("sha256")
    .update(document.title)
    .update("\n")
    .update(document.body_text)
    .update("\n")
    .update(document.locator)
    .update("\n")
    .update(document.source_type)
    .digest("hex");
}

function hashPayload(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function buildLedgerSummary(document: NormalizedSourceDocument): string {
  const prefix = `[SOURCE:${document.source_system}]`;
  const bodySnippet = document.body_text.replace(/\s+/g, " ").slice(0, 240);
  return `${prefix} ${document.title} :: ${bodySnippet}`;
}

function buildLedgerDecisions(document: NormalizedSourceDocument): string[] {
  return [
    `Source ID: ${document.source_id}`,
    `Source Item: ${document.source_item_id}`,
    `Source Type: ${document.source_type}`,
    `Locator: ${document.locator}`,
  ];
}

async function queueEmbedding(ledgerEntryId: string, document: NormalizedSourceDocument): Promise<void> {
  if (!GOOGLE_API_KEY) return;
  try {
    const embedding = await getLLMProvider().generateEmbedding(
      `${document.title}\n${document.body_text.slice(0, 4000)}`
    );
    const storage = await getStorage();
    await storage.patchLedger(ledgerEntryId, {
      embedding: JSON.stringify(embedding),
    });
  } catch (err) {
    debugLog(`[source_ingestion] Embedding generation failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
  }
}

function statusForSource(sourceId: string, clientProfileId?: string) {
  return clientProfileId
    ? getProfileSourceStatus(clientProfileId, sourceId)
    : getSourceStatus(sourceId);
}

async function countOutstandingBridgeRequests(sourceId: string, clientProfileId?: string): Promise<number> {
  const records = await listBridgeRequests({
    source_id: sourceId,
    client_profile_id: clientProfileId,
  });
  return records.filter((record) => record.status === "pending" || record.status === "claimed").length;
}

async function ingestNormalizedDocuments(args: {
  source_id: string;
  client_profile_id?: string;
  source_kind: SourceKind;
  documents: NormalizedSourceDocument[];
  dry_run?: boolean;
}) {
  const entries: SourceIngestResult["entries"] = [];
  let ingestedCount = 0;
  let skippedCount = 0;
  const storage = await getStorage();

  for (const normalized of args.documents) {
    const contentHash = normalized.sync_metadata.content_hash || hashDocument(normalized);
    normalized.sync_metadata.content_hash = contentHash;
    normalized.sync_metadata.retrieved_at = normalized.retrieved_at;

    const existingIndex = await getSourceIndexRecord(
      normalized.source_id,
      normalized.source_item_id,
      args.client_profile_id
    );
    if (existingIndex?.content_hash === contentHash) {
      skippedCount += 1;
      entries.push({
        source_item_id: normalized.source_item_id,
        title: normalized.title,
        locator: normalized.locator,
        ledger_entry_id: existingIndex.ledger_entry_id,
        action: "skipped",
      });
      continue;
    }

    if (args.dry_run) {
      ingestedCount += 1;
      entries.push({
        source_item_id: normalized.source_item_id,
        title: normalized.title,
        locator: normalized.locator,
        action: "ingested",
      });
      continue;
    }

    if (existingIndex?.ledger_entry_id) {
      await storage.softDeleteLedger(
        existingIndex.ledger_entry_id,
        PRISM_USER_ID,
        `source_update:${normalized.source_id}:${normalized.source_item_id}`
      );
    }

    const saveResult = await storage.saveLedger({
      project: normalized.project,
      conversation_id: `source:${normalized.source_id}:${normalized.source_item_id}`,
      summary: buildLedgerSummary(normalized),
      user_id: PRISM_USER_ID,
      decisions: buildLedgerDecisions(normalized),
      keywords: toKeywordArray(`${normalized.title} ${normalized.body_text.slice(0, 1000)}`),
    });
    const savedEntry = Array.isArray(saveResult) ? saveResult[0] : saveResult;
    const ledgerEntryId = (savedEntry as Record<string, unknown>)?.id as string | undefined;
    if (!ledgerEntryId) {
      throw new Error(`Storage backend did not return a ledger id for source item "${normalized.source_item_id}"`);
    }

    const indexRecord: SourceIndexRecord = {
      client_profile_id: args.client_profile_id,
      source_id: normalized.source_id,
      source_kind: args.source_kind,
      source_item_id: normalized.source_item_id,
      source_system: normalized.source_system,
      source_type: normalized.source_type,
      project: normalized.project,
      title: normalized.title,
      locator: normalized.locator,
      ledger_entry_id: ledgerEntryId,
      content_hash: contentHash,
      retrieved_at: normalized.retrieved_at,
      updated_at: normalized.updated_at,
      provenance: normalized.provenance,
      sync_metadata: normalized.sync_metadata,
    };

    await saveSourceIndexRecord(indexRecord);
    void queueEmbedding(ledgerEntryId, normalized);

    ingestedCount += 1;
    entries.push({
      source_item_id: normalized.source_item_id,
      title: normalized.title,
      locator: normalized.locator,
      ledger_entry_id: ledgerEntryId,
      action: "ingested",
    });
  }

  return {
    ingestedCount,
    skippedCount,
    entries,
  };
}

function buildBridgeRequestRecord(args: {
  source_id: string;
  client_profile_id?: string;
  project?: string;
  mode: "ingest" | "sync" | "preview";
  paths?: string[];
  locators?: string[];
  item_ids?: string[];
  checkpoint?: SourceCheckpoint;
  config: RegisteredSourceConfig;
}): BridgeRequestRecord {
  const operationConfig = args.config.fetch?.tool_name ? args.config.fetch : args.config.discovery;
  if (!operationConfig?.tool_name) {
    throw new Error(`mcp_bridge source "${args.source_id}" requires discovery.tool_name or fetch.tool_name`);
  }
  const now = new Date().toISOString();
  const requestContext = {
    checkpoint: args.checkpoint,
    source: args.config,
    item: {
      paths: args.paths || [],
      locators: args.locators || [],
      item_ids: args.item_ids || [],
    },
  };
  const requestArguments = Object.fromEntries(
    Object.entries(operationConfig.arguments || {}).map(([key, value]) => [
      key,
      renderTemplate(value, requestContext),
    ])
  );
  return {
    request_id: randomUUID(),
    source_id: args.source_id,
    client_profile_id: args.client_profile_id,
    source_kind: "mcp_bridge",
    project: args.project || args.config.default_project || args.config.source_id,
    mode: args.mode,
    status: "pending",
    created_at: now,
    updated_at: now,
    checkpoint: args.checkpoint,
    request: {
      tool_name: operationConfig.tool_name,
      arguments: requestArguments,
      payload_format: operationConfig.payload_format || "json",
      array_path: operationConfig.array_path,
      operation: args.config.fetch?.tool_name ? "fetch" : "discovery",
    },
  };
}

function buildBridgeCheckpoint(
  config: RegisteredSourceConfig,
  previous: SourceCheckpoint | undefined,
  payload: unknown,
  discoveredItems: Array<{ locator: string; updated_at?: string }>
): SourceCheckpoint | undefined {
  const incrementalMode = config.incremental_mode || "timestamp_locator";
  if (incrementalMode === "none" || incrementalMode === "full_scan_dedup") {
    return previous;
  }
  if (incrementalMode === "cursor_token") {
    const cursorCandidate = typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>).cursor ?? (payload as Record<string, unknown>).next_cursor
      : undefined;
    return {
      cursor: typeof cursorCandidate === "string" ? cursorCandidate : previous?.cursor,
      last_synced_at: previous?.last_synced_at,
      last_item_locator: previous?.last_item_locator,
    };
  }
  if (discoveredItems.length === 0) return previous;
  const latest = discoveredItems.reduce((acc, item) => {
    const updated = item.updated_at || "";
    const bestUpdated = acc.updated_at || "";
    if (updated > bestUpdated) return item;
    if (updated === bestUpdated && item.locator > acc.locator) return item;
    return acc;
  }, discoveredItems[0]);
  return {
    cursor: previous?.cursor,
    last_synced_at: latest.updated_at || previous?.last_synced_at,
    last_item_locator: latest.locator,
  };
}

async function queueBridgeRequestForSource(args: {
  source_id: string;
  client_profile_id?: string;
  project?: string;
  limit?: number;
  paths?: string[];
  locators?: string[];
  item_ids?: string[];
  dry_run?: boolean;
  mode: "ingest" | "sync";
  config: RegisteredSourceConfig;
  previousStatus?: SourceStatusRecord | null;
}): Promise<SourceIngestResult> {
  const bridgeRequest = buildBridgeRequestRecord({
    ...args,
    mode: args.dry_run ? "preview" : args.mode,
    checkpoint: args.mode === "sync" ? args.previousStatus?.checkpoint : undefined,
  });

  if (!args.dry_run) {
    await saveBridgeRequest(bridgeRequest);
    const pendingBridgeRequests = (args.previousStatus?.pending_bridge_requests || 0) + 1;
    await saveSourceStatus({
      client_profile_id: args.client_profile_id,
      source_id: args.source_id,
      source_kind: "mcp_bridge",
      updated_at: new Date().toISOString(),
      checkpoint: args.previousStatus?.checkpoint,
      last_ingest_at: args.mode === "ingest" ? new Date().toISOString() : args.previousStatus?.last_ingest_at,
      last_sync_at: args.mode === "sync" ? new Date().toISOString() : args.previousStatus?.last_sync_at,
      last_failure_at: args.previousStatus?.last_failure_at,
      last_error: null,
      pending_bridge_requests: pendingBridgeRequests,
      last_result: {
        discovered: 0,
        fetched: 0,
        ingested: 0,
        skipped: 0,
        dry_run: false,
        queued: 1,
      },
    });
  }

  return {
    client_profile_id: args.client_profile_id,
    source_id: args.source_id,
    source_kind: "mcp_bridge",
    project: args.project || args.config.default_project || args.config.source_id,
    dry_run: Boolean(args.dry_run),
    discovered: 0,
    fetched: 0,
    ingested: 0,
    skipped: 0,
    queued: 1,
    checkpoint: args.previousStatus?.checkpoint,
    bridge_requests: [bridgeRequest.request_id],
    entries: [],
  };
}

export async function runSourceIngestion(args: {
  source_id: string;
  client_profile_id?: string;
  project?: string;
  limit?: number;
  paths?: string[];
  locators?: string[];
  item_ids?: string[];
  dry_run?: boolean;
  mode: "ingest" | "sync";
}): Promise<SourceIngestResult> {
  const { config } = await resolveSourceConfig(args.source_id, args.client_profile_id);
  if (!config) {
    throw new Error(`No registered source found for "${args.source_id}"`);
  }
  if (!isSourceEnabled(config)) {
    throw new Error(`Source "${args.source_id}" is disabled`);
  }

  const sourceKind = sourceKindForConfig(config);
  const previousStatus = await statusForSource(args.source_id, args.client_profile_id);
  if (sourceKind === "mcp_bridge") {
    return queueBridgeRequestForSource({
      ...args,
      config,
      previousStatus,
    });
  }

  const adapter = resolveSourceAdapter(config);
  if (!adapter) {
    throw new Error(`No adapter registered for source kind "${sourceKind}"`);
  }

  const checkpoint = args.mode === "sync" ? previousStatus?.checkpoint : undefined;

  try {
    const discovered = await adapter.discover(config, {
      mode: args.mode,
      checkpoint,
      paths: args.paths,
      locators: args.locators,
      item_ids: args.item_ids,
      limit: args.limit || config.limits?.max_items,
    });

    const documents: NormalizedSourceDocument[] = [];
    let fetchedCount = 0;
    for (const item of discovered) {
      const fetched = await adapter.fetch(config, item);
      fetchedCount += 1;
      documents.push(await adapter.normalize(config, item, fetched, args.project));
    }

    const { ingestedCount, skippedCount, entries } = await ingestNormalizedDocuments({
      source_id: args.source_id,
      client_profile_id: args.client_profile_id,
      source_kind: sourceKind,
      documents,
      dry_run: args.dry_run,
    });

    const nextCheckpoint = !args.dry_run
      ? adapter.buildCheckpoint?.(config, discovered, checkpoint) || checkpoint
      : checkpoint;
    const now = new Date().toISOString();

    if (!args.dry_run) {
      await saveSourceStatus({
        client_profile_id: args.client_profile_id,
        source_id: args.source_id,
        source_kind: sourceKind,
        updated_at: now,
        checkpoint: nextCheckpoint,
        last_ingest_at: args.mode === "ingest" ? now : previousStatus?.last_ingest_at,
        last_sync_at: args.mode === "sync" ? now : previousStatus?.last_sync_at,
        last_failure_at: previousStatus?.last_failure_at,
        last_error: null,
        pending_bridge_requests: previousStatus?.pending_bridge_requests || 0,
        last_result: {
          discovered: discovered.length,
          fetched: fetchedCount,
          ingested: ingestedCount,
          skipped: skippedCount,
          dry_run: false,
        },
      });
    }

    return {
      client_profile_id: args.client_profile_id,
      source_id: args.source_id,
      source_kind: sourceKind,
      project: args.project || config.default_project || config.source_id,
      dry_run: Boolean(args.dry_run),
      discovered: discovered.length,
      fetched: fetchedCount,
      ingested: ingestedCount,
      skipped: skippedCount,
      checkpoint: nextCheckpoint,
      entries,
    };
  } catch (err) {
    const now = new Date().toISOString();
    await saveSourceStatus({
      client_profile_id: args.client_profile_id,
      source_id: args.source_id,
      source_kind: sourceKind,
      updated_at: now,
      checkpoint,
      last_ingest_at: previousStatus?.last_ingest_at,
      last_sync_at: previousStatus?.last_sync_at,
      last_failure_at: now,
      last_error: err instanceof Error ? err.message : String(err),
      pending_bridge_requests: previousStatus?.pending_bridge_requests || 0,
      last_result: previousStatus?.last_result,
    });
    throw err;
  }
}

export async function runSourcePreview(args: {
  source_id: string;
  client_profile_id?: string;
  project?: string;
  limit?: number;
  paths?: string[];
  locators?: string[];
  item_ids?: string[];
  payload?: string;
  payload_format?: SourcePayloadFormat;
}): Promise<SourcePreviewResult> {
  const { config } = await resolveSourceConfig(args.source_id, args.client_profile_id);
  if (!config) {
    throw new Error(`No registered source found for "${args.source_id}"`);
  }
  const sourceKind = sourceKindForConfig(config);
  if (sourceKind === "mcp_bridge") {
    const bridgeRequest = buildBridgeRequestRecord({
      source_id: args.source_id,
      client_profile_id: args.client_profile_id,
      project: args.project,
      mode: "preview",
      paths: args.paths,
      locators: args.locators,
      item_ids: args.item_ids,
      config,
    });

    if (!args.payload) {
      return {
        source_id: args.source_id,
        client_profile_id: args.client_profile_id,
        source_kind: sourceKind,
        discovered: [],
        normalized: [],
        mapping_errors: [],
        bridge_request: bridgeRequest,
      };
    }

    const parsed = parsePayload(args.payload, args.payload_format || bridgeRequest.request.payload_format);
    const discovered = buildDiscoveredItemsFromPayload(config, parsed, bridgeRequest.request.array_path);
    const normalized = discovered.map((item) =>
      buildNormalizedSourceDocument(config, item, {
        raw_payload: item.raw_item,
        payload_format: args.payload_format || bridgeRequest.request.payload_format,
        updated_at: item.updated_at,
      }, args.project)
    );
    return {
      source_id: args.source_id,
      client_profile_id: args.client_profile_id,
      source_kind: sourceKind,
      discovered,
      normalized,
      mapping_errors: [],
      bridge_request: bridgeRequest,
    };
  }

  const adapter = resolveSourceAdapter(config);
  if (!adapter) {
    throw new Error(`No adapter registered for source kind "${sourceKind}"`);
  }
  const discovered = await adapter.discover(config, {
    mode: "ingest",
    paths: args.paths,
    locators: args.locators,
    item_ids: args.item_ids,
    limit: args.limit || Math.min(3, config.limits?.max_items || 3),
  });
  const normalized: NormalizedSourceDocument[] = [];
  const mappingErrors: string[] = [];
  for (const item of discovered) {
    try {
      const fetched = await adapter.fetch(config, item);
      normalized.push(await adapter.normalize(config, item, fetched, args.project));
    } catch (error) {
      mappingErrors.push(error instanceof Error ? error.message : String(error));
    }
  }
  return {
    source_id: args.source_id,
    client_profile_id: args.client_profile_id,
    source_kind: sourceKind,
    discovered,
    normalized,
    mapping_errors: mappingErrors,
  };
}

export async function getSourceStatusSummary(
  sourceId: string,
  clientProfileId?: string
): Promise<SourceStatusRecord | null> {
  return statusForSource(sourceId, clientProfileId);
}

export async function claimSourceBridgeRequests(args: {
  source_id?: string;
  client_profile_id?: string;
  claimed_by: string;
  limit?: number;
}) {
  return claimBridgeRequests({
    ...args,
  });
}

export async function submitSourceBridgeResult(args: {
  request_id: string;
  payload?: string;
  payload_format?: SourcePayloadFormat;
  documents?: NormalizedSourceDocument[];
  error?: string;
}) {
  const request = await getBridgeRequest(args.request_id);
  if (!request) {
    throw new Error(`No bridge request found for "${args.request_id}"`);
  }

  const existingResult = await getBridgeResult(request.request_id, request.client_profile_id, request.source_id);
  if (request.status === "completed" && existingResult) {
    return {
      request_id: request.request_id,
      source_id: request.source_id,
      client_profile_id: request.client_profile_id,
      status: "completed",
      ingested: existingResult.ingested || 0,
      skipped: existingResult.skipped || 0,
    };
  }

  const previousStatus = await statusForSource(request.source_id, request.client_profile_id);
  if (args.error) {
    const now = new Date().toISOString();
    const failedRequest: BridgeRequestRecord = {
      ...request,
      status: "failed",
      updated_at: now,
      completed_at: now,
      error: args.error,
    };
    await saveBridgeRequest(failedRequest);
    const failedResult: BridgeResultRecord = {
      request_id: request.request_id,
      source_id: request.source_id,
      client_profile_id: request.client_profile_id,
      created_at: existingResult?.created_at || now,
      updated_at: now,
      status: "failed",
      error: args.error,
    };
    await saveBridgeResult(failedResult);
    await saveSourceStatus({
      client_profile_id: request.client_profile_id,
      source_id: request.source_id,
      source_kind: "mcp_bridge",
      updated_at: now,
      checkpoint: request.checkpoint,
      last_ingest_at: previousStatus?.last_ingest_at,
      last_sync_at: previousStatus?.last_sync_at,
      last_failure_at: now,
      last_error: args.error,
      pending_bridge_requests: await countOutstandingBridgeRequests(request.source_id, request.client_profile_id),
      last_result: previousStatus?.last_result,
    });
    return {
      request_id: request.request_id,
      source_id: request.source_id,
      client_profile_id: request.client_profile_id,
      status: "failed",
      ingested: 0,
      skipped: 0,
      error: args.error,
    };
  }

  const { config } = await resolveSourceConfig(request.source_id, request.client_profile_id);
  if (!config) {
    throw new Error(`No registered source found for "${request.source_id}"`);
  }

  const documents = args.documents?.length
    ? args.documents
    : (() => {
        const payload = parsePayload(args.payload || "", args.payload_format || request.request.payload_format);
        const discovered = buildDiscoveredItemsFromPayload(config, payload, request.request.array_path);
        return discovered.map((item) =>
          buildNormalizedSourceDocument(config, item, {
            raw_payload: item.raw_item,
            payload_format: args.payload_format || request.request.payload_format,
            updated_at: item.updated_at,
          }, request.project)
        );
      })();

  const { ingestedCount, skippedCount } = await ingestNormalizedDocuments({
    source_id: request.source_id,
    client_profile_id: request.client_profile_id,
    source_kind: "mcp_bridge",
    documents,
  });

  const parsedPayload = args.payload
    ? parsePayload(args.payload, args.payload_format || request.request.payload_format)
    : undefined;
  const discoveredForCheckpoint = parsedPayload !== undefined
    ? buildDiscoveredItemsFromPayload(config, parsedPayload, request.request.array_path)
    : documents.map((document) => ({
        locator: document.locator,
        updated_at: document.updated_at,
      }));
  const nextCheckpoint = request.mode === "sync"
    ? buildBridgeCheckpoint(config, request.checkpoint, parsedPayload, discoveredForCheckpoint)
    : previousStatus?.checkpoint;
  const now = new Date().toISOString();
  const completedRequest: BridgeRequestRecord = {
    ...request,
    status: "completed",
    updated_at: now,
    completed_at: now,
    error: null,
  };
  await saveBridgeRequest(completedRequest);
  await saveBridgeResult({
    request_id: request.request_id,
    source_id: request.source_id,
    client_profile_id: request.client_profile_id,
    created_at: existingResult?.created_at || now,
    updated_at: now,
    status: "ingested",
    payload_format: args.payload_format || request.request.payload_format,
    payload_hash: args.payload ? hashPayload(args.payload) : undefined,
    ingested: ingestedCount,
    skipped: skippedCount,
    error: null,
  });

  await saveSourceStatus({
    client_profile_id: request.client_profile_id,
    source_id: request.source_id,
    source_kind: "mcp_bridge",
    updated_at: now,
    checkpoint: nextCheckpoint,
    last_ingest_at: request.mode === "ingest" ? now : previousStatus?.last_ingest_at,
    last_sync_at: request.mode === "sync" ? now : previousStatus?.last_sync_at,
    last_failure_at: previousStatus?.last_failure_at,
    last_error: null,
    pending_bridge_requests: await countOutstandingBridgeRequests(request.source_id, request.client_profile_id),
    last_result: {
      discovered: documents.length,
      fetched: documents.length,
      ingested: ingestedCount,
      skipped: skippedCount,
      dry_run: false,
      queued: 0,
    },
  });

  return {
    request_id: request.request_id,
    source_id: request.source_id,
    client_profile_id: request.client_profile_id,
    status: "completed",
    ingested: ingestedCount,
    skipped: skippedCount,
  };
}

export async function searchSourceRecords(args: {
  client_profile_id?: string;
  source_id?: string;
  source_kind?: string;
  source_system?: string;
  project?: string;
  query?: string;
  limit?: number;
  workspace_id?: string;
  author?: string;
  editor?: string;
}) {
  const storage = await getStorage();
  const limit = args.limit || 10;

  const filterSourceRecords = (records: SourceIndexRecord[]) => {
    let filtered = records;
    if (args.source_id) {
      filtered = filtered.filter((record) => record.source_id === args.source_id);
    }
    if (args.source_kind) {
      filtered = filtered.filter((record) => record.source_kind === args.source_kind);
    }
    if (args.source_system) {
      filtered = filtered.filter((record) => record.source_system === args.source_system);
    }
    if (args.project) {
      filtered = filtered.filter((record) => record.project === args.project);
    }
    if (args.workspace_id) {
      filtered = filtered.filter((record) => record.provenance.workspace_id === args.workspace_id);
    }
    if (args.author) {
      filtered = filtered.filter((record) => record.provenance.author === args.author);
    }
    if (args.editor) {
      filtered = filtered.filter((record) => record.provenance.editor === args.editor);
    }
    return filtered;
  };

  if (args.query) {
    const knowledge = await storage.searchKnowledge({
      project: args.project || null,
      keywords: toKeywordArray(args.query),
      category: null,
      queryText: args.query,
      limit,
      userId: PRISM_USER_ID,
      activation: undefined,
    });
    if (!knowledge) {
      return { count: 0, results: [] };
    }
    const ledgerIds = (knowledge.results as Array<Record<string, unknown>>)
      .map((result) => typeof result.id === "string" ? result.id : null)
      .filter((value): value is string => Boolean(value));
    let indexed = args.client_profile_id
      ? await listSourceIndexRecordsByLedgerIds(ledgerIds, args.client_profile_id)
      : await listAllSourceIndexRecordsByLedgerIds(ledgerIds);
    indexed = filterSourceRecords(indexed);

    const metadataByLedgerId = new Map(indexed.map((record) => [record.ledger_entry_id, record]));
    const results = (knowledge.results as Array<Record<string, unknown>>)
      .filter((result) => typeof result.id === "string" && metadataByLedgerId.has(result.id))
      .map((result) => ({
        ...result,
        source: metadataByLedgerId.get(result.id as string),
      }));
    return { count: results.length, results };
  }

  let indexed = await listSourceIndexRecords({
    source_id: args.source_id,
    source_system: args.source_system,
    client_profile_id: args.client_profile_id,
    project: args.project,
    limit,
  });
  if (!args.client_profile_id) {
    indexed = await listAllSourceIndexRecords({
      source_id: args.source_id,
      source_system: args.source_system,
      project: args.project,
      limit,
    });
  }
  indexed = filterSourceRecords(indexed);
  const ledgerEntries = indexed.length > 0
    ? await storage.getLedgerEntries({
        user_id: `eq.${PRISM_USER_ID}`,
        ids: indexed.map((record) => record.ledger_entry_id),
        select: "id,project,summary,created_at",
      })
    : [];
  const entriesById = new Map(
    (ledgerEntries as Array<Record<string, unknown>>).map((entry) => [entry.id as string, entry])
  );

  return {
    count: indexed.length,
    results: indexed.map((record) => ({
      ...(entriesById.get(record.ledger_entry_id) || {}),
      source: record,
    })),
  };
}
