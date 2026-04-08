import { glob, readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import type {
  RegisteredSourceConfig,
  SourceAdapter,
  SourceCheckpoint,
  SourceDiscoveredItem,
  SourceDiscoveryRequest,
  SourceFetchedItem,
} from "./types.js";
import { buildNormalizedSourceDocument } from "./declarative.js";

const DEFAULT_FILE_EXTENSIONS = [".md", ".txt", ".log", ".json", ".csv"];

async function walkFiles(rootPath: string): Promise<string[]> {
  const entries = await readdir(rootPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const absolutePath = join(rootPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walkFiles(absolutePath));
    } else if (entry.isFile()) {
      files.push(absolutePath);
    }
  }

  return files;
}

function allowedExtensions(config: RegisteredSourceConfig): string[] {
  const configured = config.discovery?.allowed_extensions?.filter(Boolean)
    ?? config.file_extensions?.filter(Boolean)
    ?? [];
  return configured.length > 0 ? configured : DEFAULT_FILE_EXTENSIONS;
}

function matchesExtension(filePath: string, extensions: string[]): boolean {
  return extensions.includes(extname(filePath).toLowerCase());
}

function compareDiscoveredItems(a: SourceDiscoveredItem, b: SourceDiscoveredItem): number {
  const updatedCompare = (a.updated_at || "").localeCompare(b.updated_at || "");
  if (updatedCompare !== 0) return updatedCompare;
  return a.locator.localeCompare(b.locator);
}

export const filesystemSourceAdapter: SourceAdapter = {
  id: "local_files",
  source_kind: "filesystem",
  execution_mode: "filesystem",

  async discover(config: RegisteredSourceConfig, request: SourceDiscoveryRequest): Promise<SourceDiscoveredItem[]> {
    const explicitPaths = request.paths?.length
      ? request.paths.map((filePath) => resolve(filePath))
      : config.discovery?.paths?.map((filePath) => resolve(filePath)) || [];
    const roots = config.discovery?.roots?.map((root) => resolve(root))
      || (config.root_path ? [resolve(config.root_path)] : []);
    const globs = config.discovery?.globs || [];
    const rootFiles = (await Promise.all(roots.map((root) => walkFiles(root)))).flat();
    const globFiles = (
      await Promise.all(globs.map(async (pattern) => {
        const matches: string[] = [];
        for await (const match of glob(pattern)) {
          matches.push(resolve(String(match)));
        }
        return matches;
      }))
    ).flat();
    const paths = Array.from(new Set([...explicitPaths, ...rootFiles, ...globFiles]));
    const extensions = allowedExtensions(config);
    const discovered: SourceDiscoveredItem[] = [];

    for (const filePath of paths) {
      if (!matchesExtension(filePath, extensions)) continue;
      const fileStat = await stat(filePath);
      const updated_at = fileStat.mtime.toISOString();
      if (request.checkpoint?.last_synced_at) {
        if (updated_at < request.checkpoint.last_synced_at) continue;
        if (
          updated_at === request.checkpoint.last_synced_at &&
          request.checkpoint.last_item_locator &&
          filePath <= request.checkpoint.last_item_locator
        ) {
          continue;
        }
      }
      if (
        request.item_ids?.length &&
        !request.item_ids.includes(filePath)
      ) continue;
      discovered.push({
        item_id: filePath,
        locator: filePath,
        updated_at,
        raw_item: {
          path: filePath,
          updated_at,
        },
        metadata: {
          size_bytes: fileStat.size,
          raw_item: {
            path: filePath,
            updated_at,
          },
        },
      });
    }

    discovered.sort(compareDiscoveredItems);
    return request.limit ? discovered.slice(0, request.limit) : discovered;
  },

  async fetch(_config: RegisteredSourceConfig, item: SourceDiscoveredItem): Promise<SourceFetchedItem> {
    const content = await readFile(item.locator, "utf8");
    return {
      title: basename(item.locator),
      body_text: content,
      raw_payload: {
        title: basename(item.locator),
        body_text: content,
        locator: item.locator,
      },
      source_type: "text/plain",
      updated_at: item.updated_at,
      sync_metadata: {
        upstream_updated_at: item.updated_at,
      },
    };
  },

  async normalize(
    config: RegisteredSourceConfig,
    item: SourceDiscoveredItem,
    fetched: SourceFetchedItem,
    projectOverride?: string
  ) {
    return buildNormalizedSourceDocument(config, item, fetched, projectOverride);
  },

  buildCheckpoint(config: RegisteredSourceConfig, items: SourceDiscoveredItem[], previous?: SourceCheckpoint): SourceCheckpoint | undefined {
    if (config.incremental_mode === "none" || config.incremental_mode === "full_scan_dedup") {
      return previous;
    }
    if (items.length === 0) return previous;
    const latest = items.reduce((acc, item) => {
      if (!acc || compareDiscoveredItems(acc, item) <= 0) {
        return item;
      }
      return acc;
    }, items[0]);

    return {
      last_synced_at: latest.updated_at || previous?.last_synced_at,
      last_item_locator: latest.locator,
    };
  },
};
