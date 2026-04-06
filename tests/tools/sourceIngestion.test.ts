import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getStorageMock,
  getRegisteredSourceMock,
  getSourceStatusMock,
  getSourceIndexRecordMock,
  listSourceIndexRecordsMock,
  listSourceIndexRecordsByLedgerIdsMock,
  saveSourceStatusMock,
  saveSourceIndexRecordMock,
  resolveSourceAdapterMock,
  generateEmbeddingMock,
} = vi.hoisted(() => ({
  getStorageMock: vi.fn(),
  getRegisteredSourceMock: vi.fn(),
  getSourceStatusMock: vi.fn(),
  getSourceIndexRecordMock: vi.fn(),
  listSourceIndexRecordsMock: vi.fn(),
  listSourceIndexRecordsByLedgerIdsMock: vi.fn(),
  saveSourceStatusMock: vi.fn(),
  saveSourceIndexRecordMock: vi.fn(),
  resolveSourceAdapterMock: vi.fn(),
  generateEmbeddingMock: vi.fn(),
}));

vi.mock("../../src/storage/index.js", () => ({
  getStorage: getStorageMock,
}));

vi.mock("../../src/sources/config.js", () => ({
  getRegisteredSource: getRegisteredSourceMock,
  getSourceStatus: getSourceStatusMock,
  getSourceIndexRecord: getSourceIndexRecordMock,
  listSourceIndexRecords: listSourceIndexRecordsMock,
  listSourceIndexRecordsByLedgerIds: listSourceIndexRecordsByLedgerIdsMock,
  saveSourceStatus: saveSourceStatusMock,
  saveSourceIndexRecord: saveSourceIndexRecordMock,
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
  isSourceIngestArgs,
  isSourceSearchArgs,
  isSourceStatusArgs,
  isSourceSyncArgs,
} from "../../src/tools/sourceDefinitions.js";
import {
  sourceIngestHandler,
  sourceSearchHandler,
  sourceStatusHandler,
  sourceSyncHandler,
} from "../../src/tools/sourceHandlers.js";

describe("source ingestion tools", () => {
  const storage = {
    saveLedger: vi.fn(),
    patchLedger: vi.fn(),
    searchKnowledge: vi.fn(),
    getLedgerEntries: vi.fn(),
  };

  const adapter = {
    id: "local_files",
    execution_mode: "filesystem" as const,
    discover: vi.fn(),
    fetch: vi.fn(),
    normalize: vi.fn(),
    buildCheckpoint: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getStorageMock.mockResolvedValue(storage);
    getRegisteredSourceMock.mockResolvedValue({
      source_id: "transcripts",
      connector_name: "local_files",
      execution_mode: "filesystem",
      auth_mode: "preauthenticated",
      root_path: "/tmp/transcripts",
      default_project: "prism-mcp",
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    });
    getSourceStatusMock.mockResolvedValue(null);
    getSourceIndexRecordMock.mockResolvedValue(null);
    listSourceIndexRecordsMock.mockResolvedValue([]);
    listSourceIndexRecordsByLedgerIdsMock.mockResolvedValue([]);
    saveSourceStatusMock.mockResolvedValue(undefined);
    saveSourceIndexRecordMock.mockResolvedValue(undefined);
    resolveSourceAdapterMock.mockReturnValue(adapter);
    generateEmbeddingMock.mockResolvedValue([0.1, 0.2, 0.3]);
    storage.saveLedger.mockResolvedValue([{ id: "ledger-1", created_at: "2026-04-06T00:00:00.000Z" }]);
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

  it("filters knowledge search results by source metadata", async () => {
    listSourceIndexRecordsByLedgerIdsMock.mockResolvedValue([
      {
        ledger_entry_id: "ledger-1",
        source_id: "transcripts",
        source_system: "local_files",
        locator: "/tmp/transcripts/one.txt",
        title: "Call transcript",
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

  it("lists indexed source records when no query is supplied", async () => {
    listSourceIndexRecordsMock.mockResolvedValue([
      {
        source_id: "transcripts",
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

  it("type guards accept valid ingest/sync/search/status args", () => {
    expect(isSourceIngestArgs({ source_id: "transcripts", paths: ["/tmp/one.txt"], dry_run: true })).toBe(true);
    expect(isSourceSyncArgs({ source_id: "transcripts", limit: 5 })).toBe(true);
    expect(isSourceStatusArgs({ source_id: "transcripts" })).toBe(true);
    expect(isSourceSearchArgs({ source_system: "local_files", query: "transcript" })).toBe(true);
  });

  it("type guards reject malformed ingest/sync/search/status args", () => {
    expect(isSourceIngestArgs({ source_id: "transcripts", dry_run: "yes" })).toBe(false);
    expect(isSourceSyncArgs({ source_id: 1 })).toBe(false);
    expect(isSourceStatusArgs({})).toBe(false);
    expect(isSourceSearchArgs({ limit: "ten" })).toBe(false);
  });
});
