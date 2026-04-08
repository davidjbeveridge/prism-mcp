import type {
  NormalizedSourceDocument,
  RegisteredSourceConfig,
  SourceAdapter,
  SourceCheckpoint,
  SourceDiscoveredItem,
  SourceDiscoveryRequest,
  SourceFetchedItem,
} from "./types.js";

function buildHeaders(config: RegisteredSourceConfig): HeadersInit {
  const headers: Record<string, string> = {};
  if (config.auth_mode === "token") {
    const token = config.auth_config?.token || process.env.PRISM_SOURCE_TOKEN;
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

export const genericHttpSourceAdapter: SourceAdapter = {
  id: "generic_http",
  execution_mode: "http_api",

  async discover(config: RegisteredSourceConfig, request: SourceDiscoveryRequest): Promise<SourceDiscoveredItem[]> {
    const locators = request.locators?.length
      ? request.locators
      : config.base_locator
        ? [config.base_locator]
        : [];
    const items = locators.map((locator) => ({
      item_id: locator,
      locator,
    }));
    return request.limit ? items.slice(0, request.limit) : items;
  },

  async fetch(config: RegisteredSourceConfig, item: SourceDiscoveredItem): Promise<SourceFetchedItem> {
    const response = await fetch(item.locator, {
      headers: buildHeaders(config),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} while fetching ${item.locator}`);
    }

    const contentType = response.headers.get("content-type") || "text/plain";
    const bodyText = await response.text();
    const lastModified = response.headers.get("last-modified") || undefined;
    const etag = response.headers.get("etag") || undefined;
    return {
      title: item.locator,
      body_text: bodyText,
      source_type: contentType.split(";")[0].trim(),
      updated_at: lastModified || item.updated_at,
      sync_metadata: {
        etag,
        upstream_updated_at: lastModified || item.updated_at,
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
      title: fetched.title || item.locator,
      body_text: fetched.body_text,
      locator: item.locator,
      created_at: fetched.created_at || now,
      updated_at: fetched.updated_at || now,
      retrieved_at: now,
      tags: fetched.tags || config.tags || [],
      provenance: {
        system: config.connector_name,
        source_type: fetched.source_type || "text/plain",
        locator: item.locator,
        workspace_id: config.provenance_defaults?.workspace_id,
        workspace_name: config.provenance_defaults?.workspace_name,
        author: config.provenance_defaults?.author,
        editor: config.provenance_defaults?.editor,
        retrieval_mode: "http_api",
        metadata: fetched.provenance?.metadata,
      },
      sync_metadata: {
        ...(fetched.sync_metadata || {}),
        upstream_updated_at: fetched.updated_at || now,
        retrieved_at: now,
      },
    };
  },

  buildCheckpoint(items: SourceDiscoveredItem[], previous?: SourceCheckpoint): SourceCheckpoint | undefined {
    if (items.length === 0) return previous;
    return {
      last_item_locator: items[items.length - 1].locator,
      last_synced_at: items[items.length - 1].updated_at || previous?.last_synced_at,
    };
  },
};
