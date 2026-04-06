import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getStorageMock,
  getSettingMock,
  getAllSettingsMock,
  listDurableMemoryIdsMock,
  pinDurableMemoryMock,
  unpinDurableMemoryMock,
  generateEmbeddingMock,
} = vi.hoisted(() => ({
  getStorageMock: vi.fn(),
  getSettingMock: vi.fn(),
  getAllSettingsMock: vi.fn(),
  listDurableMemoryIdsMock: vi.fn(),
  pinDurableMemoryMock: vi.fn(),
  unpinDurableMemoryMock: vi.fn(),
  generateEmbeddingMock: vi.fn(),
}));

vi.mock("../../src/storage/index.js", () => ({
  getStorage: getStorageMock,
}));

vi.mock("../../src/storage/configStorage.js", () => ({
  getSetting: getSettingMock,
  getAllSettings: getAllSettingsMock,
}));

vi.mock("../../src/utils/durableMemory.js", () => ({
  listDurableMemoryIds: listDurableMemoryIdsMock,
  pinDurableMemory: pinDurableMemoryMock,
  unpinDurableMemory: unpinDurableMemoryMock,
}));

vi.mock("../../src/utils/logger.js", () => ({
  debugLog: vi.fn(),
}));

vi.mock("../../src/utils/keywordExtractor.js", () => ({
  toKeywordArray: (value: string) => value.split(/\s+/).filter(Boolean),
}));

vi.mock("../../src/utils/llm/factory.js", () => ({
  getLLMProvider: () => ({
    generateEmbedding: generateEmbeddingMock,
  }),
}));

vi.mock("../../src/utils/git.js", () => ({
  getCurrentGitState: () => ({ isRepo: false }),
  getGitDrift: vi.fn(),
}));

vi.mock("../../src/utils/tracing.js", () => ({
  createMemoryTrace: vi.fn(() => ({ trace: true })),
  traceToContentBlock: vi.fn(() => ({ type: "text", text: "trace" })),
}));

vi.mock("../../src/utils/autoCapture.js", () => ({
  captureLocalEnvironment: vi.fn(),
}));

vi.mock("../../src/utils/imageCaptioner.js", () => ({
  fireCaptionAsync: vi.fn(),
}));

vi.mock("../../src/utils/crdtMerge.js", () => ({
  mergeHandoff: vi.fn(),
  dbToHandoffSchema: vi.fn(),
  sanitizeForMerge: vi.fn(),
}));

vi.mock("../../src/observability/graphMetrics.js", () => ({
  recordCognitiveRoute: vi.fn(),
}));

vi.mock("../../src/utils/cognitiveMemory.js", () => ({
  computeEffectiveImportance: (importance: number) => importance,
  recordMemoryAccess: vi.fn(),
}));

vi.mock("../../src/utils/actrActivation.js", () => ({
  baseLevelActivation: vi.fn(() => 0),
  candidateScopedSpreadingActivation: vi.fn(() => 0),
  compositeRetrievalScore: vi.fn((similarity: number) => similarity),
}));

vi.mock("../../src/sdm/stateMachine.js", () => ({
  HdcStateMachine: class {},
}));

vi.mock("../../src/sdm/conceptDictionary.js", () => ({
  ConceptDictionary: class {},
}));

vi.mock("../../src/sdm/policyGateway.js", () => ({
  PolicyGateway: class {},
}));

vi.mock("../../src/sdm/sdmEngine.js", () => ({
  getSdmEngine: vi.fn(),
}));

vi.mock("../../src/tools/commonHelpers.js", () => ({
  redactSettings: vi.fn(),
  toMarkdown: vi.fn(),
  formatRulesBlock: vi.fn(),
  applySentinelBlock: vi.fn(),
  SENTINEL_START: "start",
  SENTINEL_END: "end",
  REDACT_PATTERNS: [],
}));

vi.mock("../../src/server.js", () => ({
  notifyResourceUpdate: vi.fn(),
}));

vi.mock("../../src/config.js", () => ({
  GOOGLE_API_KEY: "test-key",
  PRISM_USER_ID: "user-1",
  PRISM_AUTO_CAPTURE: false,
  PRISM_CAPTURE_PORTS: "",
  PRISM_ACTR_ENABLED: false,
  PRISM_ACTR_DECAY: 0.5,
  PRISM_ACTR_WEIGHT_SIMILARITY: 1,
  PRISM_ACTR_WEIGHT_ACTIVATION: 0,
  PRISM_ACTR_SIGMOID_MIDPOINT: 0.5,
  PRISM_ACTR_SIGMOID_STEEPNESS: 1,
  PRISM_ACTR_MAX_ACCESSES_PER_ENTRY: 10,
  PRISM_HDC_ENABLED: false,
  PRISM_HDC_EXPLAINABILITY_ENABLED: false,
  PRISM_HDC_POLICY_FALLBACK_THRESHOLD: 0,
  PRISM_HDC_POLICY_CLARIFY_THRESHOLD: 0,
}));

import { sessionLoadContextHandler } from "../../src/tools/ledgerHandlers.js";
import {
  knowledgePinHandler,
  knowledgeSearchHandler,
  knowledgeUnpinHandler,
  sessionSearchMemoryHandler,
} from "../../src/tools/graphHandlers.js";

describe("durable memory tools", () => {
  const storage = {
    loadContext: vi.fn(),
    getLedgerEntries: vi.fn(),
    searchKnowledge: vi.fn(),
    searchMemory: vi.fn(),
    getLinksFrom: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getStorageMock.mockResolvedValue(storage);
    getSettingMock.mockResolvedValue("");
    getAllSettingsMock.mockResolvedValue({});
    listDurableMemoryIdsMock.mockResolvedValue([]);
    pinDurableMemoryMock.mockResolvedValue(true);
    unpinDurableMemoryMock.mockResolvedValue(true);
    generateEmbeddingMock.mockResolvedValue([0.1, 0.2, 0.3]);
    storage.loadContext.mockResolvedValue({
      last_summary: "Current focus",
      recent_sessions: [],
      metadata: { briefing_generated_at: Date.now() },
    });
    storage.getLedgerEntries.mockResolvedValue([]);
    storage.searchKnowledge.mockResolvedValue({
      count: 0,
      results: [],
    });
    storage.searchMemory.mockResolvedValue([]);
    storage.getLinksFrom.mockResolvedValue([]);
  });

  it("adds pinned durable memory to session context", async () => {
    listDurableMemoryIdsMock.mockResolvedValue(["durable-1"]);
    storage.getLedgerEntries.mockResolvedValue([
      {
        id: "durable-1",
        summary: "Pinned implementation invariant",
        created_at: "2026-04-01T00:00:00.000Z",
        importance: 6,
      },
    ]);

    const result = await sessionLoadContextHandler({
      project: "prism-mcp",
      level: "quick",
    });

    expect(result.isError).toBe(false);
    expect(result.content[0].text).toContain("[📌 DURABLE MEMORY]");
    expect(result.content[0].text).toContain("Pinned implementation invariant");
  });

  it("pins a known ledger entry as durable knowledge", async () => {
    storage.getLedgerEntries.mockResolvedValue([
      { id: "entry-1", project: "prism-mcp", summary: "Important rule" },
    ]);

    const result = await knowledgePinHandler({ id: "entry-1" });

    expect(pinDurableMemoryMock).toHaveBeenCalledWith("prism-mcp", "entry-1");
    expect(result.content[0].text).toContain("pinned as durable knowledge");
  });

  it("unpins a known ledger entry", async () => {
    storage.getLedgerEntries.mockResolvedValue([
      { id: "entry-1", project: "prism-mcp", summary: "Important rule" },
    ]);

    const result = await knowledgeUnpinHandler({ id: "entry-1" });

    expect(unpinDurableMemoryMock).toHaveBeenCalledWith("prism-mcp", "entry-1");
    expect(result.content[0].text).toContain("Durable pin removed");
  });

  it("blends durable entries into keyword knowledge search", async () => {
    listDurableMemoryIdsMock.mockResolvedValue(["entry-1", "entry-2"]);
    storage.searchKnowledge.mockResolvedValue({
      count: 1,
      results: [
        { id: "entry-1", project: "prism-mcp", summary: "Existing hit" },
      ],
    });
    storage.getLedgerEntries.mockResolvedValue([
      {
        id: "entry-2",
        project: "prism-mcp",
        summary: "Pinned supplement",
        created_at: "2026-04-02T00:00:00.000Z",
        importance: 8,
      },
    ]);

    const result = await knowledgeSearchHandler({
      project: "prism-mcp",
      query: "implementation",
      limit: 5,
    });

    expect(result.content[0].text).toContain("\"is_durable\": true");
    expect(result.content[0].text).toContain("Pinned supplement");
    expect(result.content[0].text).toContain("\"retrieval_hint\": \"durable_memory\"");
  });

  it("blends durable entries into semantic search results", async () => {
    listDurableMemoryIdsMock.mockResolvedValue(["entry-2"]);
    storage.searchMemory.mockResolvedValue([
      {
        id: "entry-1",
        project: "prism-mcp",
        session_date: "2026-04-01",
        summary: "Primary semantic result",
        similarity: 0.84,
      },
    ]);
    storage.getLedgerEntries.mockResolvedValue([
      {
        id: "entry-2",
        project: "prism-mcp",
        session_date: "2026-04-02",
        created_at: "2026-04-02T00:00:00.000Z",
        summary: "Pinned semantic supplement",
        importance: 0,
      },
    ]);

    const result = await sessionSearchMemoryHandler({
      project: "prism-mcp",
      query: "semantic recall",
      limit: 5,
      similarity_threshold: 0.5,
    });

    expect(result.isError).toBe(false);
    expect(result.content[0].text).toContain("Pinned semantic supplement");
    expect(result.content[0].text).toContain("Durable: pinned knowledge");
  });
});
