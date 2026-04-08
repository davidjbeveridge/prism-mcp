import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, writeFile, utimes } from "node:fs/promises";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const kCustomPromisify = Symbol.for("nodejs.util.promisify.custom");

const { execFileMock } = vi.hoisted(() => ({
  execFileMock: vi.fn(),
}));

vi.mock("node:child_process", async () => {
  const actual = await vi.importActual<typeof import("node:child_process")>("node:child_process");
  return {
    ...actual,
    execFile: execFileMock,
  };
});

import { filesystemSourceAdapter } from "../../src/sources/filesystemAdapter.js";
import { genericCliSourceAdapter } from "../../src/sources/cliAdapter.js";
import { genericHttpSourceAdapter } from "../../src/sources/genericHttpAdapter.js";
import type { RegisteredSourceConfig } from "../../src/sources/types.js";

describe("filesystemSourceAdapter", () => {
  let tempRoot = "";

  afterEach(async () => {
    vi.restoreAllMocks();
    if (tempRoot) {
      await rm(tempRoot, { recursive: true, force: true });
      tempRoot = "";
    }
  });

  it("discovers text-like files from the configured root path", async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "prism-source-files-"));
    await mkdir(join(tempRoot, "nested"));
    await writeFile(join(tempRoot, "one.md"), "# One\nhello");
    await writeFile(join(tempRoot, "nested", "two.txt"), "two");
    await writeFile(join(tempRoot, "ignore.bin"), "nope");

    const config: RegisteredSourceConfig = {
      source_id: "transcripts",
      connector_name: "local_files",
      execution_mode: "filesystem",
      auth_mode: "preauthenticated",
      root_path: tempRoot,
      file_extensions: [".md", ".txt"],
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const discovered = await filesystemSourceAdapter.discover(config, {});

    expect(discovered).toHaveLength(2);
    expect(discovered.map((item) => item.locator)).toEqual(
      expect.arrayContaining([join(tempRoot, "one.md"), join(tempRoot, "nested", "two.txt")])
    );
  });

  it("supports incremental sync using checkpoint timestamps", async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "prism-source-sync-"));
    const older = join(tempRoot, "older.md");
    const newer = join(tempRoot, "newer.md");
    await writeFile(older, "older");
    await writeFile(newer, "newer");
    const oldDate = new Date("2026-04-01T00:00:00.000Z");
    const newDate = new Date("2026-04-05T00:00:00.000Z");
    await utimes(older, oldDate, oldDate);
    await utimes(newer, newDate, newDate);

    const config: RegisteredSourceConfig = {
      source_id: "transcripts",
      connector_name: "local_files",
      execution_mode: "filesystem",
      auth_mode: "preauthenticated",
      root_path: tempRoot,
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const discovered = await filesystemSourceAdapter.discover(config, {
      checkpoint: { last_synced_at: "2026-04-03T00:00:00.000Z" },
    });

    expect(discovered).toHaveLength(1);
    expect(discovered[0].locator).toBe(newer);
  });

  it("uses locator tie-breakers for same-timestamp incremental sync", async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "prism-source-tie-break-"));
    const aPath = join(tempRoot, "a.md");
    const bPath = join(tempRoot, "b.md");
    await writeFile(aPath, "a");
    await writeFile(bPath, "b");
    const sameDate = new Date("2026-04-05T00:00:00.000Z");
    await utimes(aPath, sameDate, sameDate);
    await utimes(bPath, sameDate, sameDate);

    const config: RegisteredSourceConfig = {
      source_id: "transcripts",
      connector_name: "local_files",
      execution_mode: "filesystem",
      auth_mode: "preauthenticated",
      root_path: tempRoot,
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const discovered = await filesystemSourceAdapter.discover(config, {
      mode: "sync",
      checkpoint: {
        last_synced_at: "2026-04-05T00:00:00.000Z",
        last_item_locator: aPath,
      },
      limit: 1,
    });

    expect(discovered).toHaveLength(1);
    expect(discovered[0].locator).toBe(bPath);
  });

  it("fetches and normalizes a filesystem item into a source document", async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "prism-source-normalize-"));
    const filePath = join(tempRoot, "meeting.txt");
    await writeFile(filePath, "line one\nline two");

    const config: RegisteredSourceConfig = {
      source_id: "transcripts",
      connector_name: "local_files",
      execution_mode: "filesystem",
      auth_mode: "preauthenticated",
      root_path: tempRoot,
      default_project: "prism-mcp",
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const [item] = await filesystemSourceAdapter.discover(config, { paths: [filePath] });
    const fetched = await filesystemSourceAdapter.fetch(config, item);
    const normalized = await filesystemSourceAdapter.normalize(config, item, fetched, "override-project");

    expect(normalized.source_item_id).toBe(filePath);
    expect(normalized.project).toBe("override-project");
    expect(normalized.body_text).toContain("line one");
    expect(normalized.provenance.locator).toBe(filePath);
  });
});

describe("genericHttpSourceAdapter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches and normalizes an HTTP locator", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/plain", "last-modified": "2026-04-05T00:00:00.000Z", "etag": "\"abc\"" }),
      text: async () => "remote body",
    })));

    const config: RegisteredSourceConfig = {
      source_id: "docs",
      connector_name: "generic_http",
      execution_mode: "http_api",
      auth_mode: "none",
      base_locator: "https://example.com/doc.txt",
      default_project: "prism-mcp",
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const [item] = await genericHttpSourceAdapter.discover(config, {});
    const fetched = await genericHttpSourceAdapter.fetch(config, item);
    const normalized = await genericHttpSourceAdapter.normalize(config, item, fetched, undefined);

    expect(normalized.source_system).toBe("generic_http");
    expect(normalized.project).toBe("prism-mcp");
    expect(normalized.body_text).toBe("remote body");
    expect(normalized.locator).toBe("https://example.com/doc.txt");
    expect(normalized.updated_at).toBe("2026-04-05T00:00:00.000Z");
    expect(normalized.sync_metadata.etag).toBe("\"abc\"");
  });
});

describe("genericCliSourceAdapter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    execFileMock.mockReset();
  });

  it("discovers and normalizes CLI output", async () => {
    (execFileMock as any)[kCustomPromisify] = vi.fn(async () => ({
      stdout: JSON.stringify([{ id: "row-1", locator: "gh://1", body: "cli body" }]),
      stderr: "",
    }));
    execFileMock.mockImplementation((_command, _args, optionsOrCallback, maybeCallback) => {
      const callback = typeof optionsOrCallback === "function" ? optionsOrCallback : maybeCallback;
      callback?.(null, JSON.stringify([{ id: "row-1", locator: "gh://1", body: "cli body" }]), "");
      return {} as never;
    });

    const config: RegisteredSourceConfig = {
      source_id: "cli-source",
      connector_name: "generic_cli",
      source_kind: "cli",
      execution_mode: "cli_command",
      auth_mode: "preauthenticated",
      command: "gh",
      discovery: {
        command: "gh",
        args: ["issue", "list", "--json", "id,url,body"],
        payload_format: "json",
      },
      normalize: {
        source_item_id_path: "item.id",
        locator_path: "item.locator",
        body_path: "fetch.body",
        title_template: "CLI item {{item.id}}",
      },
      default_project: "prism-mcp",
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const [item] = await genericCliSourceAdapter.discover(config, {});
    const fetched = await genericCliSourceAdapter.fetch(config, item);
    const normalized = await genericCliSourceAdapter.normalize(config, item, fetched, undefined);

    expect(item.item_id).toBe("row-1");
    expect(fetched.body_text).toContain("\"row-1\"");
    expect(normalized.source_system).toBe("generic_cli");
    expect(normalized.title).toBe("CLI item row-1");
    expect(normalized.locator).toBe("gh://1");
  });

  it("surfaces CLI failures", async () => {
    (execFileMock as any)[kCustomPromisify] = vi.fn(async () => {
      throw new Error("boom");
    });
    execFileMock.mockImplementation((_command, _args, optionsOrCallback, maybeCallback) => {
      const callback = typeof optionsOrCallback === "function" ? optionsOrCallback : maybeCallback;
      callback?.(new Error("boom") as Error & { code?: number }, "", "stderr");
      return {} as never;
    });

    const config: RegisteredSourceConfig = {
      source_id: "cli-source",
      connector_name: "generic_cli",
      source_kind: "cli",
      execution_mode: "cli_command",
      auth_mode: "preauthenticated",
      command: "gh",
      discovery: {
        command: "gh",
        args: ["issue", "list"],
        payload_format: "text",
      },
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    await expect(genericCliSourceAdapter.discover(config, {})).rejects.toThrow("boom");
  });
});
