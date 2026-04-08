import { createHash } from "node:crypto";
import { getStorage } from "../storage/index.js";
import { PRISM_USER_ID, GOOGLE_API_KEY } from "../config.js";
import { getLLMProvider } from "../utils/llm/factory.js";
import { toKeywordArray } from "../utils/keywordExtractor.js";
import { debugLog } from "../utils/logger.js";
import {
  getSourceIndexRecord,
  listSourceIndexRecords,
  listSourceIndexRecordsByLedgerIds,
  resolveSourceConfig,
  saveSourceIndexRecord,
  saveSourceStatus,
  getSourceStatus,
  getProfileSourceStatus,
} from "./config.js";
import { resolveSourceAdapter } from "./adapters.js";
import type {
  NormalizedSourceDocument,
  SourceCheckpoint,
  SourceIndexRecord,
  SourceIngestResult,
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
  if (config.disabled) {
    throw new Error(`Source "${args.source_id}" is disabled`);
  }

  const adapter = resolveSourceAdapter(config.connector_name);
  if (!adapter) {
    throw new Error(`No adapter registered for connector "${config.connector_name}"`);
  }

  const previousStatus = args.client_profile_id
    ? await getProfileSourceStatus(args.client_profile_id, args.source_id)
    : await getSourceStatus(args.source_id);
  const checkpoint = args.mode === "sync" ? previousStatus?.checkpoint : undefined;
  try {
    const discovered = await adapter.discover(config, {
      mode: args.mode,
      checkpoint,
      paths: args.paths,
      locators: args.locators,
      item_ids: args.item_ids,
      limit: args.limit,
    });

    const entries: SourceIngestResult["entries"] = [];
    let fetchedCount = 0;
    let ingestedCount = 0;
    let skippedCount = 0;
    const storage = await getStorage();

    for (const item of discovered) {
      const fetched = await adapter.fetch(config, item);
      fetchedCount += 1;
      const normalized = await adapter.normalize(config, item, fetched, args.project);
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

    const nextCheckpoint = !args.dry_run
      ? adapter.buildCheckpoint?.(discovered, checkpoint) || checkpoint
      : checkpoint;
    const now = new Date().toISOString();
    if (!args.dry_run) {
      const status: SourceStatusRecord = {
        client_profile_id: args.client_profile_id,
        source_id: args.source_id,
        updated_at: now,
        checkpoint: nextCheckpoint,
        last_ingest_at: args.mode === "ingest" ? now : previousStatus?.last_ingest_at,
        last_sync_at: args.mode === "sync" ? now : previousStatus?.last_sync_at,
        last_failure_at: previousStatus?.last_failure_at,
        last_error: null,
        last_result: {
          discovered: discovered.length,
          fetched: fetchedCount,
          ingested: ingestedCount,
          skipped: skippedCount,
          dry_run: false,
        },
      };
      await saveSourceStatus(status);
    }

    return {
      client_profile_id: args.client_profile_id,
      source_id: args.source_id,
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
      updated_at: now,
      checkpoint,
      last_ingest_at: previousStatus?.last_ingest_at,
      last_sync_at: previousStatus?.last_sync_at,
      last_failure_at: now,
      last_error: err instanceof Error ? err.message : String(err),
      last_result: previousStatus?.last_result,
    });
    throw err;
  }
}

export async function getSourceStatusSummary(sourceId: string): Promise<SourceStatusRecord | null> {
  return getSourceStatus(sourceId);
}

export async function searchSourceRecords(args: {
  client_profile_id?: string;
  source_id?: string;
  source_system?: string;
  project?: string;
  query?: string;
  limit?: number;
}) {
  const storage = await getStorage();
  const limit = args.limit || 10;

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
    let indexed = await listSourceIndexRecordsByLedgerIds(ledgerIds, args.client_profile_id);
    if (args.source_id) {
      indexed = indexed.filter((record) => record.source_id === args.source_id);
    }
    if (args.source_system) {
      indexed = indexed.filter((record) => record.source_system === args.source_system);
    }

    const metadataByLedgerId = new Map(indexed.map((record) => [record.ledger_entry_id, record]));
    const results = (knowledge.results as Array<Record<string, unknown>>)
      .filter((result) => typeof result.id === "string" && metadataByLedgerId.has(result.id))
      .map((result) => ({
        ...result,
        source: metadataByLedgerId.get(result.id as string),
      }));
    return { count: results.length, results };
  }

  const indexed = await listSourceIndexRecords({
    source_id: args.source_id,
    source_system: args.source_system,
    client_profile_id: args.client_profile_id,
    project: args.project,
    limit,
  });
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
