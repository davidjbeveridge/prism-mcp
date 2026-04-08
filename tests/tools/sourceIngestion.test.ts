import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  claimBridgeRequestsMock,
  getBridgeRequestMock,
  getBridgeResultMock,
  getStorageMock,
  deleteProfileSourceMock,
  getProfileSourceMock,
  getProfileSourceStatusMock,
  getSourceStatusMock,
  getSourceIndexRecordMock,
  listAllSourceIndexRecordsMock,
  listAllSourceIndexRecordsByLedgerIdsMock,
  listBridgeRequestsMock,
  listSourceIndexRecordsMock,
  listSourceIndexRecordsByLedgerIdsMock,
  listProfileSourcesMock,
  resolveSourceConfigMock,
  saveBridgeRequestMock,
  saveBridgeResultMock,
  saveProfileSourceMock,
  saveSourceStatusMock,
  saveSourceIndexRecordMock,
  resolveSourceAdapterMock,
  generateEmbeddingMock,
} = vi.hoisted(() => ({
  claimBridgeRequestsMock: vi.fn(),
  getBridgeRequestMock: vi.fn(),
  getBridgeResultMock: vi.fn(),
  getStorageMock: vi.fn(),
  deleteProfileSourceMock: vi.fn(),
  getProfileSourceMock: vi.fn(),
  getProfileSourceStatusMock: vi.fn(),
  getSourceStatusMock: vi.fn(),
  getSourceIndexRecordMock: vi.fn(),
  listAllSourceIndexRecordsMock: vi.fn(),
  listAllSourceIndexRecordsByLedgerIdsMock: vi.fn(),
  listBridgeRequestsMock: vi.fn(),
  listSourceIndexRecordsMock: vi.fn(),
  listSourceIndexRecordsByLedgerIdsMock: vi.fn(),
  listProfileSourcesMock: vi.fn(),
  resolveSourceConfigMock: vi.fn(),
  saveBridgeRequestMock: vi.fn(),
  saveBridgeResultMock: vi.fn(),
  saveProfileSourceMock: vi.fn(),
  saveSourceStatusMock: vi.fn(),
  saveSourceIndexRecordMock: vi.fn(),
  resolveSourceAdapterMock: vi.fn(),
  generateEmbeddingMock: vi.fn(),
}));

vi.mock("../../src/storage/index.js", () => ({
  getStorage: getStorageMock,
}));

vi.mock("../../src/sources/config.js", () => ({
  claimBridgeRequests: claimBridgeRequestsMock,
  deleteProfileSource: deleteProfileSourceMock,
  getBridgeRequest: getBridgeRequestMock,
  getBridgeResult: getBridgeResultMock,
  getProfileSource: getProfileSourceMock,
  getProfileSourceStatus: getProfileSourceStatusMock,
  getSourceStatus: getSourceStatusMock,
  getSourceIndexRecord: getSourceIndexRecordMock,
  listAllSourceIndexRecords: listAllSourceIndexRecordsMock,
  listAllSourceIndexRecordsByLedgerIds: listAllSourceIndexRecordsByLedgerIdsMock,
  listBridgeRequests: listBridgeRequestsMock,
  listSourceIndexRecords: listSourceIndexRecordsMock,
  listSourceIndexRecordsByLedgerIds: listSourceIndexRecordsByLedgerIdsMock,
  listProfileSources: listProfileSourcesMock,
  resolveSourceConfig: resolveSourceConfigMock,
  saveBridgeRequest: saveBridgeRequestMock,
  saveBridgeResult: saveBridgeResultMock,
  saveProfileSource: saveProfileSourceMock,
  saveSourceStatus: saveSourceStatusMock,
  saveSourceIndexRecord: saveSourceIndexRecordMock,
  saveRegisteredSource: vi.fn(),
}));

vi.mock("../../src/sources/adapters.js", () => ({
  resolveSourceAdapter: resolveSourceAdapterMock,
}));

vi.mock("../../src/utils/logger.js", () => ({
  debugLog: vi.fn(),
}));

vi.mock("../../src/utils/keywordExtractor.js", () => ({
  toKeywordArray: (value: string) => value.toLowerCase().split(/\W+/).filter(Boolean).slice(0, 10),
}));

vi.mock("../../src/utils/llm/factory.js", () => ({
  getLLMProvider: () => ({
    generateEmbedding: generateEmbeddingMock,
  }),
}));

vi.mock("../../src/config.js", () => ({
  GOOGLE_API_KEY: "test-key",
  PRISM_USER_ID: "user-1",
}));

import {
  isSourceBridgeClaimArgs,
  isSourceBridgeSubmitArgs,
  isSourceIngestArgs,
  isSourceProfileDeleteArgs,
  isSourceProfileListArgs,
  isSourceProfileRegisterArgs,
  isSourcePreviewArgs,
  isSourceSearchArgs,
  isSourceStatusArgs,
  isSourceSyncArgs,
} from "../../src/tools/sourceDefinitions.js";
import {
  sourceBridgeClaimHandler,
  sourceBridgeSubmitHandler,
  sourceIngestHandler,
  sourceProfileDeleteHandler,
  sourceProfileListHandler,
  sourceProfilePromoteHandler,
  sourceProfileRegisterHandler,
  sourcePreviewHandler,
  sourceSearchHandler,
  sourceStatusHandler,
  sourceSyncHandler,
} from "../../src/tools/sourceHandlers.js";

describe("source ingestion tools", () => {
  const storage = {
    saveLedger: vi.fn(),
    softDeleteLedger: vi.fn(),
    patchLedger: vi.fn(),
    searchKnowledge: vi.fn(),
    getLedgerEntries: vi.fn(),
  };

  const adapter = {
    id: "local_files",
    source_kind: "filesystem" as const,
    execution_mode: "filesystem" as const,
    discover: vi.fn(),
    fetch: vi.fn(),
    normalize: vi.fn(),
    buildCheckpoint: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getStorageMock.mockResolvedValue(storage);
    resolveSourceConfigMock.mockResolvedValue({
      scope: "shared",
      config: {
      source_id: "transcripts",
      connector_name: "local_files",
      source_kind: "filesystem",
      execution_mode: "filesystem",
      auth_mode: "preauthenticated",
      root_path: "/tmp/transcripts",
      default_project: "prism-mcp",
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
      },
    });
    getProfileSourceMock.mockResolvedValue(null);
    getProfileSourceStatusMock.mockResolvedValue(null);
    getSourceStatusMock.mockResolvedValue(null);
    getSourceIndexRecordMock.mockResolvedValue(null);
    listAllSourceIndexRecordsMock.mockResolvedValue([]);
    listAllSourceIndexRecordsByLedgerIdsMock.mockResolvedValue([]);
    listBridgeRequestsMock.mockResolvedValue([]);
    listSourceIndexRecordsMock.mockResolvedValue([]);
    listSourceIndexRecordsByLedgerIdsMock.mockResolvedValue([]);
    listProfileSourcesMock.mockResolvedValue([]);
    claimBridgeRequestsMock.mockResolvedValue([]);
    getBridgeRequestMock.mockResolvedValue(null);
    getBridgeResultMock.mockResolvedValue(null);
    saveBridgeRequestMock.mockResolvedValue(undefined);
    saveBridgeResultMock.mockResolvedValue(undefined);
    saveProfileSourceMock.mockResolvedValue(undefined);
    deleteProfileSourceMock.mockResolvedValue(undefined);
    saveSourceStatusMock.mockResolvedValue(undefined);
    saveSourceIndexRecordMock.mockResolvedValue(undefined);
    resolveSourceAdapterMock.mockReturnValue(adapter);
    generateEmbeddingMock.mockResolvedValue([0.1, 0.2, 0.3]);
    storage.saveLedger.mockResolvedValue([{ id: "ledger-1", created_at: "2026-04-06T00:00:00.000Z" }]);
    storage.softDeleteLedger.mockResolvedValue(undefined);
    storage.patchLedger.mockResolvedValue(undefined);
    storage.searchKnowledge.mockResolvedValue({ count: 1, results: [{ id: "ledger-1", summary: "Transcript hit", project: "prism-mcp" }] });
    storage.getLedgerEntries.mockResolvedValue([{ id: "ledger-1", summary: "Transcript hit", project: "prism-mcp", created_at: "2026-04-06T00:00:00.000Z" }]);
    adapter.discover.mockResolvedValue([{ item_id: "item-1", locator: "/tmp/transcripts/one.txt", updated_at: "2026-04-05T00:00:00.000Z" }]);
    adapter.fetch.mockResolvedValue({ body_text: "transcript body", title: "Call transcript", updated_at: "2026-04-05T00:00:00.000Z" });
    adapter.normalize.mockResolvedValue({
      source_id: "transcripts",
      source_item_id: "item-1",
      source_system: "local_files",
      source_type: "text/plain",
      project: "prism-mcp",
      title: "Call transcript",
      body_text: "transcript body",
      locator: "/tmp/transcripts/one.txt",
      created_at: "2026-04-05T00:00:00.000Z",
      updated_at: "2026-04-05T00:00:00.000Z",
      retrieved_at: "2026-04-06T00:00:00.000Z",
      provenance: {
        system: "local_files",
        source_type: "text/plain",
        locator: "/tmp/transcripts/one.txt",
        retrieval_mode: "filesystem",
      },
      sync_metadata: {
        upstream_updated_at: "2026-04-05T00:00:00.000Z",
        content_hash: "abc123",
      },
    });
    adapter.buildCheckpoint.mockReturnValue({ last_synced_at: "2026-04-05T00:00:00.000Z" });
  });

  it("does not persist success status during dry-run sync", async () => {
    await sourceSyncHandler({
      source_id: "transcripts",
      dry_run: true,
    });

    expect(saveSourceStatusMock).not.toHaveBeenCalled();
    expect(saveSourceIndexRecordMock).not.toHaveBeenCalled();
    expect(storage.saveLedger).not.toHaveBeenCalled();
  });

  it("records failure state without advancing the checkpoint", async () => {
    getSourceStatusMock.mockResolvedValue({
      source_id: "transcripts",
      checkpoint: { last_synced_at: "2026-04-04T00:00:00.000Z", last_item_locator: "/tmp/old.txt" },
      last_sync_at: "2026-04-04T00:00:00.000Z",
    });
    adapter.fetch.mockRejectedValueOnce(new Error("fetch failed"));

    await expect(sourceSyncHandler({ source_id: "transcripts" })).rejects.toThrow("fetch failed");

    expect(saveSourceStatusMock).toHaveBeenCalledWith(expect.objectContaining({
      checkpoint: { last_synced_at: "2026-04-04T00:00:00.000Z", last_item_locator: "/tmp/old.txt" },
      last_error: "fetch failed",
      last_failure_at: expect.any(String),
    }));
  });

  it("ingests new source documents into the ledger and saves source status", async () => {
    const result = await sourceIngestHandler({
      source_id: "transcripts",
      project: "prism-mcp",
      paths: ["/tmp/transcripts/one.txt"],
    });

    expect(adapter.discover).toHaveBeenCalled();
    expect(storage.saveLedger).toHaveBeenCalledTimes(1);
    expect(saveSourceIndexRecordMock).toHaveBeenCalledTimes(1);
    expect(saveSourceStatusMock).toHaveBeenCalledTimes(1);
    expect(storage.patchLedger).toHaveBeenCalledWith("ledger-1", expect.objectContaining({ embedding: "[0.1,0.2,0.3]" }));
    expect(result.content[0].text).toContain("ingested=1");
  });

  it("skips unchanged source items when the content hash matches", async () => {
    getSourceIndexRecordMock.mockResolvedValue({
      source_id: "transcripts",
      source_item_id: "item-1",
      ledger_entry_id: "ledger-1",
      content_hash: "abc123",
    });

    const result = await sourceIngestHandler({
      source_id: "transcripts",
    });

    expect(storage.saveLedger).not.toHaveBeenCalled();
    expect(result.content[0].text).toContain("skipped=1");
  });

  it("uses saved status checkpoints during source sync", async () => {
    getSourceStatusMock.mockResolvedValue({
      source_id: "transcripts",
      checkpoint: { last_synced_at: "2026-04-04T00:00:00.000Z" },
    });

    await sourceSyncHandler({
      source_id: "transcripts",
      limit: 10,
    });

    expect(adapter.discover).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        checkpoint: { last_synced_at: "2026-04-04T00:00:00.000Z" },
        limit: 10,
        mode: "sync",
      })
    );
  });

  it("tombstones the previous ledger entry when a source item changes", async () => {
    getSourceIndexRecordMock.mockResolvedValue({
      source_id: "transcripts",
      source_item_id: "item-1",
      ledger_entry_id: "ledger-old",
      content_hash: "old-hash",
    });

    await sourceIngestHandler({
      source_id: "transcripts",
      project: "prism-mcp",
    });

    expect(storage.softDeleteLedger).toHaveBeenCalledWith(
      "ledger-old",
      "user-1",
      "source_update:transcripts:item-1"
    );
    expect(storage.saveLedger).toHaveBeenCalledTimes(1);
  });

  it("reports source status with checkpoint and last results", async () => {
    getSourceStatusMock.mockResolvedValue({
      source_id: "transcripts",
      updated_at: "2026-04-06T00:00:00.000Z",
      checkpoint: { last_synced_at: "2026-04-05T00:00:00.000Z" },
      last_result: { discovered: 2, fetched: 2, ingested: 1, skipped: 1, dry_run: false },
    });

    const result = await sourceStatusHandler({ source_id: "transcripts" });

    expect(result.content[0].text).toContain("transcripts");
    expect(result.content[0].text).toContain("\"ingested\": 1");
    expect(result.content[0].text).toContain("\"last_synced_at\": \"2026-04-05T00:00:00.000Z\"");
  });

  it("reads status from a client profile scope when provided", async () => {
    getProfileSourceStatusMock.mockResolvedValue({
      client_profile_id: "desktop",
      source_id: "transcripts",
      updated_at: "2026-04-06T00:00:00.000Z",
      checkpoint: { last_synced_at: "2026-04-05T00:00:00.000Z" },
    });

    const result = await sourceStatusHandler({ client_profile_id: "desktop", source_id: "transcripts" });

    expect(result.content[0].text).toContain("desktop");
  });

  it("filters knowledge search results by source metadata", async () => {
    listAllSourceIndexRecordsByLedgerIdsMock.mockResolvedValue([
      {
        ledger_entry_id: "ledger-1",
        source_id: "transcripts",
        source_kind: "filesystem",
        source_system: "local_files",
        project: "prism-mcp",
        locator: "/tmp/transcripts/one.txt",
        title: "Call transcript",
        provenance: {},
      },
    ]);

    const result = await sourceSearchHandler({
      source_id: "transcripts",
      project: "prism-mcp",
      query: "transcript",
    });

    expect(storage.searchKnowledge).toHaveBeenCalled();
    expect(result.content[0].text).toContain("Call transcript");
    expect(result.content[0].text).toContain("local_files");
  });

  it("passes client_profile_id to profile-scoped source search", async () => {
    listSourceIndexRecordsByLedgerIdsMock.mockResolvedValue([
      {
        client_profile_id: "desktop",
        ledger_entry_id: "ledger-1",
        source_id: "transcripts",
        source_system: "local_files",
        locator: "/tmp/transcripts/one.txt",
        title: "Call transcript",
      },
    ]);

    await sourceSearchHandler({
      client_profile_id: "desktop",
      source_id: "transcripts",
      query: "transcript",
    });

    expect(listSourceIndexRecordsByLedgerIdsMock).toHaveBeenCalledWith(["ledger-1"], "desktop");
  });

  it("lists indexed source records when no query is supplied", async () => {
    listAllSourceIndexRecordsMock.mockResolvedValue([
      {
        source_id: "transcripts",
        source_kind: "filesystem",
        source_system: "local_files",
        project: "prism-mcp",
        source_item_id: "item-1",
        ledger_entry_id: "ledger-1",
        locator: "/tmp/transcripts/one.txt",
        title: "Call transcript",
      },
    ]);

    const result = await sourceSearchHandler({
      source_id: "transcripts",
      project: "prism-mcp",
      limit: 5,
    });

    expect(storage.getLedgerEntries).toHaveBeenCalled();
    expect(result.content[0].text).toContain("Call transcript");
  });

  it("previews bridge-backed source requests without writing memory", async () => {
    resolveSourceConfigMock.mockResolvedValueOnce({
      scope: "profile",
      config: {
        client_profile_id: "desktop",
        source_id: "slack-bridge",
        connector_name: "mcp_bridge",
        source_kind: "mcp_bridge",
        execution_mode: "http_api",
        incremental_mode: "cursor_token",
        auth_mode: "external_helper",
        discovery: {
          tool_name: "slack.search",
          arguments: { query: "channel:eng after:{{checkpoint.cursor}}" },
          payload_format: "json",
          array_path: "items",
        },
        default_project: "prism-mcp",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    });

    const result = await sourcePreviewHandler({
      client_profile_id: "desktop",
      source_id: "slack-bridge",
    });

    expect(result.content[0].text).toContain("\"tool_name\": \"slack.search\"");
    expect(storage.saveLedger).not.toHaveBeenCalled();
  });

  it("claims queued bridge work for a client companion", async () => {
    claimBridgeRequestsMock.mockResolvedValue([
      {
        request_id: "bridge-1",
        source_id: "slack-bridge",
        source_kind: "mcp_bridge",
        project: "prism-mcp",
        mode: "sync",
        status: "claimed",
        created_at: "2026-04-06T00:00:00.000Z",
        updated_at: "2026-04-06T00:00:01.000Z",
        claimed_at: "2026-04-06T00:00:01.000Z",
        claimed_by: "desktop-agent",
        request: {
          tool_name: "slack.search",
          arguments: { query: "channel:eng" },
          payload_format: "json",
          operation: "discovery",
        },
      },
    ]);

    const result = await sourceBridgeClaimHandler({
      claimed_by: "desktop-agent",
      client_profile_id: "desktop",
      source_id: "slack-bridge",
    });

    expect(claimBridgeRequestsMock).toHaveBeenCalledWith({
      claimed_by: "desktop-agent",
      client_profile_id: "desktop",
      source_id: "slack-bridge",
    });
    expect(result.content[0].text).toContain("bridge-1");
  });

  it("submits bridge results and ingests normalized documents", async () => {
    resolveSourceConfigMock.mockResolvedValueOnce({
      scope: "profile",
      config: {
        client_profile_id: "desktop",
        source_id: "slack-bridge",
        connector_name: "mcp_bridge",
        source_kind: "mcp_bridge",
        execution_mode: "http_api",
        incremental_mode: "cursor_token",
        auth_mode: "external_helper",
        default_project: "prism-mcp",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    });
    getBridgeRequestMock.mockResolvedValue({
      request_id: "bridge-1",
      source_id: "slack-bridge",
      client_profile_id: "desktop",
      source_kind: "mcp_bridge",
      project: "prism-mcp",
      mode: "sync",
      status: "claimed",
      created_at: "2026-04-06T00:00:00.000Z",
      updated_at: "2026-04-06T00:00:01.000Z",
      checkpoint: { cursor: "cursor-1" },
      request: {
        tool_name: "slack.search",
        arguments: { query: "channel:eng after:cursor-1" },
        payload_format: "json",
        operation: "discovery",
      },
    });
    getBridgeResultMock.mockResolvedValue(null);
    listBridgeRequestsMock.mockResolvedValue([]);

    const result = await sourceBridgeSubmitHandler({
      request_id: "bridge-1",
      documents: [{
        source_id: "slack-bridge",
        source_item_id: "msg-1",
        source_system: "mcp_bridge",
        source_type: "slack.message",
        project: "prism-mcp",
        title: "Slack thread",
        body_text: "hello from bridge",
        locator: "slack://msg/1",
        created_at: "2026-04-05T00:00:00.000Z",
        updated_at: "2026-04-05T00:00:00.000Z",
        retrieved_at: "2026-04-06T00:00:00.000Z",
        provenance: {
          system: "mcp_bridge",
          source_type: "slack.message",
          locator: "slack://msg/1",
          retrieval_mode: "http_api",
        },
        sync_metadata: {
          content_hash: "bridge-hash",
          cursor: "cursor-2",
        },
      }],
    });

    expect(saveBridgeRequestMock).toHaveBeenCalled();
    expect(saveBridgeResultMock).toHaveBeenCalledWith(expect.objectContaining({
      request_id: "bridge-1",
      status: "ingested",
      ingested: 1,
    }));
    expect(saveSourceIndexRecordMock).toHaveBeenCalledWith(expect.objectContaining({
      source_id: "slack-bridge",
      source_kind: "mcp_bridge",
    }));
    expect(result.content[0].text).toContain("\"status\": \"completed\"");
  });

  it("registers and lists client source profiles", async () => {
    await sourceProfileRegisterHandler({
      client_profile_id: "desktop",
      source_id: "confluence",
      connector_name: "generic_http",
      base_locator: "https://confluence.example.com/wiki",
      execution_mode: "http_api",
      auth_mode: "token",
      auth_config: { token: "secret-token" },
    });

    expect(saveProfileSourceMock).toHaveBeenCalledWith(expect.objectContaining({
      client_profile_id: "desktop",
      auth_config: { token: "secret-token" },
    }));

    listProfileSourcesMock.mockResolvedValue([
      {
        client_profile_id: "desktop",
        source_id: "confluence",
        connector_name: "generic_http",
        base_locator: "https://confluence.example.com/wiki",
        execution_mode: "http_api",
        auth_mode: "token",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    ]);
    const result = await sourceProfileListHandler({ client_profile_id: "desktop" });
    expect(result.content[0].text).toContain("confluence");
  });

  it("rejects incomplete cli source registrations before saving them", async () => {
    await expect(sourceProfileRegisterHandler({
      client_profile_id: "desktop",
      source_id: "cli-source",
      source_kind: "cli",
      auth_mode: "preauthenticated",
    })).rejects.toThrow('cli source "cli-source" requires command, discovery.command, or fetch.command');

    expect(saveProfileSourceMock).not.toHaveBeenCalled();
  });

  it("promotes and deletes client source profiles", async () => {
    getProfileSourceMock.mockResolvedValue({
      client_profile_id: "desktop",
      source_id: "confluence",
      connector_name: "generic_http",
      execution_mode: "http_api",
      auth_mode: "token",
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    });

    const promoteResult = await sourceProfilePromoteHandler({
      client_profile_id: "desktop",
      source_id: "confluence",
    });
    expect(promoteResult.isError).toBe(false);

    const deleteResult = await sourceProfileDeleteHandler({
      client_profile_id: "desktop",
      source_id: "confluence",
    });
    expect(deleteProfileSourceMock).toHaveBeenCalledWith("desktop", "confluence");
    expect(deleteResult.isError).toBe(false);
  });

  it("type guards accept valid ingest/sync/search/status args", () => {
    expect(isSourceIngestArgs({ source_id: "transcripts", paths: ["/tmp/one.txt"], dry_run: true })).toBe(true);
    expect(isSourceSyncArgs({ source_id: "transcripts", limit: 5 })).toBe(true);
    expect(isSourceStatusArgs({ source_id: "transcripts" })).toBe(true);
    expect(isSourceSearchArgs({ source_system: "local_files", query: "transcript" })).toBe(true);
    expect(isSourcePreviewArgs({ source_id: "transcripts", payload_format: "json" })).toBe(true);
    expect(isSourceBridgeClaimArgs({ claimed_by: "desktop-agent", limit: 5 })).toBe(true);
    expect(isSourceBridgeSubmitArgs({ request_id: "bridge-1", payload_format: "json" })).toBe(true);
    expect(isSourceProfileRegisterArgs({
      client_profile_id: "desktop",
      source_id: "confluence",
      connector_name: "generic_http",
      execution_mode: "http_api",
      auth_mode: "token",
      auth_config: { token: "secret" },
    })).toBe(true);
    expect(isSourceProfileListArgs({ client_profile_id: "desktop" })).toBe(true);
    expect(isSourceProfileDeleteArgs({ client_profile_id: "desktop", source_id: "confluence" })).toBe(true);
  });

  it("type guards reject malformed ingest/sync/search/status args", () => {
    expect(isSourceIngestArgs({ source_id: "transcripts", dry_run: "yes" })).toBe(false);
    expect(isSourceSyncArgs({ source_id: 1 })).toBe(false);
    expect(isSourceStatusArgs({})).toBe(false);
    expect(isSourceSearchArgs({ limit: "ten" })).toBe(false);
    expect(isSourcePreviewArgs({ source_id: "transcripts", payload_format: "yaml" })).toBe(false);
    expect(isSourceBridgeClaimArgs({ claimed_by: 1 })).toBe(false);
    expect(isSourceBridgeSubmitArgs({ request_id: "bridge-1", documents: [1] })).toBe(false);
    expect(isSourceProfileRegisterArgs({
      client_profile_id: "desktop",
      source_id: "confluence",
      connector_name: "generic_http",
      execution_mode: "http_api",
      auth_mode: "token",
      auth_config: { token: 1 },
    })).toBe(false);
  });
});
