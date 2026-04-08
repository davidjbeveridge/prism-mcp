import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getRegisteredSourceMock,
  listRegisteredSourcesMock,
  saveRegisteredSourceMock,
} = vi.hoisted(() => ({
  getRegisteredSourceMock: vi.fn(),
  listRegisteredSourcesMock: vi.fn(),
  saveRegisteredSourceMock: vi.fn(),
}));

vi.mock("../../src/sources/config.js", () => ({
  getRegisteredSource: getRegisteredSourceMock,
  listRegisteredSources: listRegisteredSourcesMock,
  saveRegisteredSource: saveRegisteredSourceMock,
}));

import {
  isSourceListArgs,
  isSourceRegisterArgs,
} from "../../src/tools/sourceDefinitions.js";
import {
  sourceListHandler,
  sourceRegisterHandler,
} from "../../src/tools/sourceHandlers.js";

describe("source registry tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRegisteredSourceMock.mockResolvedValue(null);
    listRegisteredSourcesMock.mockResolvedValue([]);
    saveRegisteredSourceMock.mockResolvedValue(undefined);
  });

  it("registers a new source definition", async () => {
    const result = await sourceRegisterHandler({
      source_id: "confluence-main",
      connector_name: "confluence",
      source_kind: "http",
      execution_mode: "http_api",
      auth_mode: "oauth",
      base_locator: "https://example.atlassian.net/wiki",
      default_project: "prism-mcp",
      tags: ["docs", "enterprise"],
    });

    expect(saveRegisteredSourceMock).toHaveBeenCalledTimes(1);
    const saved = saveRegisteredSourceMock.mock.calls[0][0];
    expect(saved.source_id).toBe("confluence-main");
    expect(saved.connector_name).toBe("confluence");
    expect(saved.provenance_defaults.retrieval_mode).toBe("http_api");
    expect(result.isError).toBe(false);
  });

  it("preserves added_at when updating an existing source", async () => {
    getRegisteredSourceMock.mockResolvedValue({
      source_id: "slack-sec",
      connector_name: "slack",
      execution_mode: "cli_command",
      auth_mode: "external_helper",
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    });

    await sourceRegisterHandler({
      source_id: "slack-sec",
      connector_name: "slack",
      source_kind: "cli",
      execution_mode: "cli_command",
      auth_mode: "external_helper",
      command: "claude slack export",
    });

    const saved = saveRegisteredSourceMock.mock.calls[0][0];
    expect(saved.added_at).toBe("2026-04-01T00:00:00.000Z");
    expect(saved.command).toBe("claude slack export");
  });

  it("lists sources and filters disabled entries by default", async () => {
    listRegisteredSourcesMock.mockResolvedValue([
      {
        source_id: "drive-team",
        connector_name: "google_drive",
        source_kind: "http",
        execution_mode: "http_api",
        auth_mode: "oauth",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
      {
        source_id: "old-slack",
        connector_name: "slack",
        source_kind: "cli",
        execution_mode: "cli_command",
        auth_mode: "external_helper",
        disabled: true,
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    ]);

    const result = await sourceListHandler({});
    const text = result.content[0].text;

    expect(text).toContain("drive-team");
    expect(text).not.toContain("old-slack");
  });

  it("supports connector and execution mode filters", async () => {
    listRegisteredSourcesMock.mockResolvedValue([
      {
        source_id: "jira-api",
        connector_name: "jira",
        source_kind: "http",
        execution_mode: "http_api",
        auth_mode: "token",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
      {
        source_id: "transcripts",
        connector_name: "local_files",
        source_kind: "filesystem",
        execution_mode: "filesystem",
        auth_mode: "preauthenticated",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    ]);

    const result = await sourceListHandler({
      execution_mode: "filesystem",
      connector_name: "local_files",
    });

    expect(result.content[0].text).toContain("transcripts");
    expect(result.content[0].text).not.toContain("jira-api");
  });

  it("supports source kind filters", async () => {
    listRegisteredSourcesMock.mockResolvedValue([
      {
        source_id: "bridge-source",
        connector_name: "mcp_bridge",
        source_kind: "mcp_bridge",
        execution_mode: "http_api",
        auth_mode: "external_helper",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
      {
        source_id: "cli-source",
        connector_name: "generic_cli",
        source_kind: "cli",
        execution_mode: "cli_command",
        auth_mode: "preauthenticated",
        added_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
    ]);

    const result = await sourceListHandler({ source_kind: "mcp_bridge" });

    expect(result.content[0].text).toContain("bridge-source");
    expect(result.content[0].text).not.toContain("cli-source");
  });

  it("type guards accept valid source args", () => {
    expect(isSourceRegisterArgs({
      source_id: "local-transcripts",
      connector_name: "local_files",
      source_kind: "filesystem",
      execution_mode: "filesystem",
      auth_mode: "preauthenticated",
      tags: ["transcripts"],
    })).toBe(true);

    expect(isSourceListArgs({
      source_kind: "http",
      execution_mode: "http_api",
      include_disabled: true,
    })).toBe(true);
  });

  it("type guards reject malformed source args", () => {
    expect(isSourceRegisterArgs({
      source_id: "broken",
      connector_name: "slack",
      execution_mode: "browser",
      auth_mode: "oauth",
    })).toBe(false);

    expect(isSourceListArgs({
      include_disabled: "yes",
    })).toBe(false);
  });
});
