import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, writeFile, utimes } from "node:fs/promises";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { filesystemSourceAdapter } from "../../src/sources/filesystemAdapter.js";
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
