import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  getProfileSourceMock,
  saveProfileSourceMock,
} = vi.hoisted(() => ({
  getProfileSourceMock: vi.fn(),
  saveProfileSourceMock: vi.fn(),
}));

vi.mock("../../src/sources/config.js", async () => {
  const actual = await vi.importActual<typeof import("../../src/sources/config.js")>("../../src/sources/config.js");
  return {
    ...actual,
    getProfileSource: getProfileSourceMock,
    saveProfileSource: saveProfileSourceMock,
  };
});

import { genericCliSourceAdapter } from "../../src/sources/cliAdapter.js";
import {
  buildDiscoveredItemsFromPayload,
  buildNormalizedSourceDocument,
} from "../../src/sources/declarative.js";
import { filesystemSourceAdapter } from "../../src/sources/filesystemAdapter.js";
import { genericHttpSourceAdapter } from "../../src/sources/genericHttpAdapter.js";
import type { RegisteredSourceConfig } from "../../src/sources/types.js";
import { isSourceProfileRegisterArgs } from "../../src/tools/sourceDefinitions.js";
import { sourceProfileRegisterHandler } from "../../src/tools/sourceHandlers.js";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function examplePath(relativePath: string) {
  return fileURLToPath(new URL(`../../examples/source-profiles/${relativePath}`, import.meta.url));
}

function fixturePath(relativePath: string) {
  return fileURLToPath(new URL(`../fixtures/source-profiles/${relativePath}`, import.meta.url));
}

async function loadJson<T>(absolutePath: string): Promise<T> {
  return JSON.parse(await readFile(absolutePath, "utf8")) as T;
}

describe("source profile examples", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    getProfileSourceMock.mockResolvedValue(null);
    saveProfileSourceMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("registers every shipped example through the current source profile handler", async () => {
    const files = [
      "filesystem/zoom-transcripts.json",
      "http/confluence-pages.json",
      "http/google-drive-documents.json",
      "http/generic-cms-template.json",
      "cli/github-gh-search.json",
      "mcp_bridge/slack-history.json",
    ];

    for (const file of files) {
      const profile = await loadJson<Record<string, unknown>>(examplePath(file));
      expect(isSourceProfileRegisterArgs(profile)).toBe(true);
      const result = await sourceProfileRegisterHandler(profile);
      expect(result.isError).toBe(false);
    }

    expect(saveProfileSourceMock).toHaveBeenCalledTimes(files.length);
  });

  it("rejects malformed copies of the shipped examples with clear validation errors", async () => {
    const filesystem = await loadJson<Record<string, unknown>>(examplePath("filesystem/zoom-transcripts.json"));
    delete filesystem.root_path;
    filesystem.discovery = {};
    await expect(sourceProfileRegisterHandler(filesystem)).rejects.toThrow(
      'filesystem source "zoom-transcripts" requires root_path, discovery.roots, or discovery.paths'
    );

    const http = await loadJson<Record<string, unknown>>(examplePath("http/confluence-pages.json"));
    delete http.base_locator;
    http.discovery = { payload_format: "json" };
    await expect(sourceProfileRegisterHandler(http)).rejects.toThrow(
      'http source "confluence-pages" requires base_locator or discovery request config'
    );

    const cli = await loadJson<Record<string, unknown>>(examplePath("cli/github-gh-search.json"));
    cli.discovery = {};
    await expect(sourceProfileRegisterHandler(cli)).rejects.toThrow(
      'cli source "github-gh-search" requires command, discovery.command, or fetch.command'
    );

    const bridge = await loadJson<Record<string, unknown>>(examplePath("mcp_bridge/slack-history.json"));
    bridge.discovery = { payload_format: "json" };
    await expect(sourceProfileRegisterHandler(bridge)).rejects.toThrow(
      'mcp_bridge source "slack-history" requires discovery.tool_name or fetch.tool_name'
    );
  });

  it("normalizes the Zoom transcript example through the filesystem adapter", async () => {
    const profile = await loadJson<RegisteredSourceConfig>(examplePath("filesystem/zoom-transcripts.json"));
    const tempDir = await mkdtemp(join(tmpdir(), "prism-zoom-"));
    const transcriptPath = join(tempDir, "call.txt");
    await writeFile(transcriptPath, "Team sync transcript", "utf8");
    profile.root_path = tempDir;
    profile.discovery = { ...(profile.discovery || {}), roots: [tempDir] };

    const discovered = await filesystemSourceAdapter.discover(profile, { mode: "ingest" });
    const fetched = await filesystemSourceAdapter.fetch(profile, discovered[0]);
    const normalized = await filesystemSourceAdapter.normalize(profile, discovered[0], fetched, profile.default_project);

    expect(normalized.source_id).toBe("zoom-transcripts");
    expect(normalized.locator).toBe(transcriptPath);
    expect(normalized.body_text).toBe("Team sync transcript");
    expect(normalized.provenance.metadata?.channel).toBe("zoom");
  });

  it("normalizes the Confluence HTTP example through the generic HTTP adapter", async () => {
    const profile = await loadJson<RegisteredSourceConfig>(examplePath("http/confluence-pages.json"));
    const discoveryPayload = await readFile(fixturePath("confluence-discovery.json"), "utf8");
    const fetchPayload = await readFile(fixturePath("confluence-fetch.json"), "utf8");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(discoveryPayload, {
        status: 200,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(fetchPayload, {
        status: 200,
        headers: { "content-type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const discovered = await genericHttpSourceAdapter.discover(profile, { mode: "ingest" });
    const fetched = await genericHttpSourceAdapter.fetch(profile, discovered[0]);
    const normalized = await genericHttpSourceAdapter.normalize(profile, discovered[0], fetched, profile.default_project);

    expect(normalized.source_item_id).toBe("12345");
    expect(normalized.title).toBe("Platform Runbook");
    expect(normalized.body_text).toContain("Runbook body");
    expect(normalized.provenance.metadata?.space_id).toBe("ENG");
  });

  it("normalizes the Google Drive HTTP example through the generic HTTP adapter", async () => {
    const profile = await loadJson<RegisteredSourceConfig>(examplePath("http/google-drive-documents.json"));
    const discoveryPayload = await readFile(fixturePath("google-drive-discovery.json"), "utf8");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(discoveryPayload, {
        status: 200,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response("Quarterly plan body", {
        status: 200,
        headers: { "content-type": "text/plain" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const discovered = await genericHttpSourceAdapter.discover(profile, { mode: "ingest" });
    const fetched = await genericHttpSourceAdapter.fetch(profile, discovered[0]);
    const normalized = await genericHttpSourceAdapter.normalize(profile, discovered[0], fetched, profile.default_project);

    expect(normalized.source_item_id).toBe("doc-1");
    expect(normalized.title).toBe("Quarterly Plan");
    expect(normalized.body_text).toBe("Quarterly plan body");
    expect(normalized.provenance.author).toBe("Alex Owner");
  });

  it("normalizes the generic CMS HTTP example through the generic HTTP adapter", async () => {
    const profile = await loadJson<RegisteredSourceConfig>(examplePath("http/generic-cms-template.json"));
    const discoveryPayload = await readFile(fixturePath("generic-cms-discovery.json"), "utf8");
    const fetchPayload = await readFile(fixturePath("generic-cms-fetch.json"), "utf8");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(discoveryPayload, {
        status: 200,
        headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(fetchPayload, {
        status: 200,
        headers: { "content-type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const discovered = await genericHttpSourceAdapter.discover(profile, { mode: "ingest" });
    const fetched = await genericHttpSourceAdapter.fetch(profile, discovered[0]);
    const normalized = await genericHttpSourceAdapter.normalize(profile, discovered[0], fetched, profile.default_project);

    expect(normalized.source_item_id).toBe("cms-42");
    expect(normalized.title).toBe("Launch Post");
    expect(normalized.body_text).toContain("Launch content");
    expect(normalized.provenance.editor).toBe("Eli Editor");
  });

  it("normalizes the gh CLI example through the generic CLI adapter", async () => {
    const profile = await loadJson<RegisteredSourceConfig>(examplePath("cli/github-gh-search.json"));
    const tempDir = await mkdtemp(join(tmpdir(), "prism-gh-"));
    const scriptPath = join(tempDir, "gh-search-fixture.js");
    await writeFile(
      scriptPath,
      [
        "const issues = [{",
        "  number: 42,",
        "  title: 'Fix flaky bridge test',",
        "  body: 'Track down intermittent failures.',",
        "  url: 'https://github.com/example/repo/issues/42',",
        "  createdAt: '2026-04-01T00:00:00.000Z',",
        "  updatedAt: '2026-04-06T00:00:00.000Z',",
        "  author: { login: 'octocat' }",
        "}];",
        "process.stdout.write(JSON.stringify(issues));",
      ].join("\n"),
      "utf8"
    );

    profile.discovery = {
      ...(profile.discovery || {}),
      command: process.execPath,
      args: [scriptPath],
    };

    const discovered = await genericCliSourceAdapter.discover(profile, { mode: "ingest" });
    const fetched = await genericCliSourceAdapter.fetch(profile, discovered[0]);
    const normalized = await genericCliSourceAdapter.normalize(profile, discovered[0], fetched, profile.default_project);

    expect(normalized.source_item_id).toBe("42");
    expect(normalized.title).toBe("Fix flaky bridge test");
    expect(normalized.body_text).toBe("Track down intermittent failures.");
    expect(normalized.provenance.author).toBe("octocat");
  });

  it("normalizes the Slack bridge example payload with the current declarative helpers", async () => {
    const profile = await loadJson<RegisteredSourceConfig>(examplePath("mcp_bridge/slack-history.json"));
    const payload = await loadJson<Record<string, unknown>>(fixturePath("slack-history-payload.json"));

    const discovered = buildDiscoveredItemsFromPayload(profile, payload, profile.discovery?.array_path);
    const normalized = buildNormalizedSourceDocument(
      profile,
      discovered[0],
      {
        raw_payload: discovered[0].raw_item,
        payload_format: "json",
        updated_at: discovered[0].updated_at,
      },
      profile.default_project
    );

    expect(discovered[0].item_id).toBe("1712572800.100000");
    expect(normalized.locator).toContain("slack://");
    expect(normalized.body_text).toBe("Deploy checklist approved.");
    expect(normalized.provenance.author).toBe("U12345");
  });

  it("keeps the operator kit discoverable in AGENTS, README, and the RFC", async () => {
    const agents = await readFile(join(REPO_ROOT, "AGENTS.md"), "utf8");
    const readme = await readFile(join(REPO_ROOT, "README.md"), "utf8");
    const rfc = await readFile(join(REPO_ROOT, "docs/rfcs/002-source-adapter-core.md"), "utf8");

    expect(agents).toContain("docs/source-profile-recipes.md");
    expect(agents).toContain("docs/mcp-bridge-companion.md");
    expect(readme).toContain("examples/source-profiles/README.md");
    expect(readme).toContain("docs/mcp-bridge-companion.md");
    expect(rfc).toContain("Historical Note");
    expect(rfc).toContain("docs/source-profile-recipes.md");
  });
});
