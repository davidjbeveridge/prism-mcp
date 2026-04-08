import { readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import type {
  NormalizedSourceDocument,
  RegisteredSourceConfig,
  SourceAdapter,
  SourceCheckpoint,
  SourceDiscoveredItem,
  SourceDiscoveryRequest,
  SourceFetchedItem,
  SourceProvenance,
} from "./types.js";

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
  const configured = config.file_extensions?.filter(Boolean) ?? [];
  return configured.length > 0 ? configured : DEFAULT_FILE_EXTENSIONS;
}

function matchesExtension(filePath: string, extensions: string[]): boolean {
  return extensions.includes(extname(filePath).toLowerCase());
}

function shouldIncludeByCheckpoint(updatedAt: string | undefined, checkpoint?: SourceCheckpoint): boolean {
  if (!checkpoint?.last_synced_at || !updatedAt) return true;
  if (updatedAt > checkpoint.last_synced_at) return true;
  if (updatedAt < checkpoint.last_synced_at) return false;
  if (!checkpoint.last_item_locator) return true;
  return true;
}

function compareDiscoveredItems(a: SourceDiscoveredItem, b: SourceDiscoveredItem): number {
  const updatedCompare = (a.updated_at || "").localeCompare(b.updated_at || "");
  if (updatedCompare !== 0) return updatedCompare;
  return a.locator.localeCompare(b.locator);
}

function buildProvenance(
  config: RegisteredSourceConfig,
  filePath: string
): SourceProvenance {
  return {
    system: config.connector_name,
    source_type: "text/plain",
    locator: filePath,
    workspace_id: config.provenance_defaults?.workspace_id,
    workspace_name: config.provenance_defaults?.workspace_name,
    author: config.provenance_defaults?.author,
    editor: config.provenance_defaults?.editor,
    retrieval_mode: "filesystem",
  };
}

export const filesystemSourceAdapter: SourceAdapter = {
  id: "local_files",
  execution_mode: "filesystem",

  async discover(config: RegisteredSourceConfig, request: SourceDiscoveryRequest): Promise<SourceDiscoveredItem[]> {
    const paths = request.paths?.length
      ? request.paths.map((filePath) => resolve(filePath))
      : config.root_path
        ? await walkFiles(resolve(config.root_path))
        : [];
    const extensions = allowedExtensions(config);
    const discovered: SourceDiscoveredItem[] = [];

    for (const filePath of paths) {
      if (!matchesExtension(filePath, extensions)) continue;
      const fileStat = await stat(filePath);
      const updated_at = fileStat.mtime.toISOString();
      if (!shouldIncludeByCheckpoint(updated_at, request.checkpoint)) continue;
      if (
        request.checkpoint?.last_synced_at &&
        updated_at === request.checkpoint.last_synced_at &&
        request.checkpoint.last_item_locator &&
        filePath <= request.checkpoint.last_item_locator
      ) {
        continue;
      }
      discovered.push({
        item_id: filePath,
        locator: filePath,
        updated_at,
        metadata: {
          size_bytes: fileStat.size,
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
  ): Promise<NormalizedSourceDocument> {
    const now = new Date().toISOString();
    return {
      source_id: config.source_id,
      source_item_id: item.item_id,
      source_system: config.connector_name,
      source_type: fetched.source_type || "text/plain",
      project: projectOverride || config.default_project || config.source_id,
      title: fetched.title || basename(item.locator),
      body_text: fetched.body_text,
      locator: item.locator,
      created_at: fetched.created_at || item.updated_at || now,
      updated_at: fetched.updated_at || item.updated_at || now,
      retrieved_at: now,
      tags: fetched.tags || config.tags || [],
      provenance: {
        ...buildProvenance(config, item.locator),
        ...(fetched.provenance || {}),
        locator: item.locator,
        source_type: fetched.source_type || "text/plain",
      },
      sync_metadata: {
        ...(fetched.sync_metadata || {}),
        upstream_updated_at: fetched.updated_at || item.updated_at || now,
        retrieved_at: now,
      },
    };
  },

  buildCheckpoint(items: SourceDiscoveredItem[], previous?: SourceCheckpoint): SourceCheckpoint | undefined {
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
