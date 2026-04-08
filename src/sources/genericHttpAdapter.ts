import type {
  RegisteredSourceConfig,
  SourceAdapter,
  SourceCheckpoint,
  SourceDiscoveredItem,
  SourceDiscoveryRequest,
  SourcePayloadFormat,
  SourceFetchedItem,
} from "./types.js";
import {
  buildNormalizedSourceDocument,
  getPathValue,
  parsePayload,
  payloadToArray,
  renderTemplate,
} from "./declarative.js";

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

function inferPayloadFormat(contentType: string | null, fallback?: SourcePayloadFormat): SourcePayloadFormat {
  if (fallback) return fallback;
  if (!contentType) return "text";
  if (contentType.includes("application/json")) return "json";
  if (contentType.includes("application/x-ndjson") || contentType.includes("application/jsonl")) return "jsonl";
  return "text";
}

async function requestText(
  config: RegisteredSourceConfig,
  locator: string,
  options?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }
) {
  const timeoutMs = config.timeouts?.request_ms || 10_000;
  const attempts = Math.max(1, config.retry?.max_attempts || 1);
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(locator, {
        method: options?.method || "GET",
        headers: {
          ...buildHeaders(config),
          ...(options?.headers || {}),
        },
        body: options?.body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} while fetching ${locator}`);
      }
      return {
        text: await response.text(),
        contentType: response.headers.get("content-type"),
        lastModified: response.headers.get("last-modified") || undefined,
        etag: response.headers.get("etag") || undefined,
      };
    } catch (error) {
      lastError = error;
      if (attempt === attempts) throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export const genericHttpSourceAdapter: SourceAdapter = {
  id: "generic_http",
  source_kind: "http",
  execution_mode: "http_api",

  async discover(config: RegisteredSourceConfig, request: SourceDiscoveryRequest): Promise<SourceDiscoveredItem[]> {
    if (request.locators?.length) {
      return request.locators.map((locator) => ({
        item_id: locator,
        locator,
        raw_item: { locator },
        metadata: { raw_item: { locator } },
      }));
    }

    const discovery = config.discovery;
    if (discovery?.locator_template || discovery?.method) {
      const locator = renderTemplate(
        discovery.locator_template || config.base_locator || "",
        { checkpoint: request.checkpoint, source: config }
      );
      const body = discovery.body_template
        ? renderTemplate(discovery.body_template, { checkpoint: request.checkpoint, source: config })
        : undefined;
      const response = await requestText(config, locator, {
        method: discovery.method,
        headers: discovery.headers,
        body,
      });
      const payloadFormat = inferPayloadFormat(response.contentType, discovery.payload_format);
      const parsed = parsePayload(response.text, payloadFormat);
      const cursor = discovery.cursor_path
        ? getPathValue(parsed, discovery.cursor_path)
        : (typeof parsed === "object" && parsed !== null
          ? (parsed as Record<string, unknown>).cursor ?? (parsed as Record<string, unknown>).next_cursor
          : undefined);
      const items = payloadToArray(parsed, discovery.array_path).map((rawItem, index) => {
        const record = typeof rawItem === "object" && rawItem !== null ? rawItem as Record<string, unknown> : {};
        const rawLocator = typeof record.locator === "string"
          ? record.locator
          : typeof record.url === "string"
            ? record.url
            : locator;
        const updatedAt = typeof record.updated_at === "string"
          ? record.updated_at
          : typeof record.updatedAt === "string"
            ? record.updatedAt
            : response.lastModified;
        return {
          item_id: typeof record.id === "string"
            ? record.id
            : typeof record.source_item_id === "string"
              ? record.source_item_id
              : `${config.source_id}:${index}`,
          locator: rawLocator,
          updated_at: updatedAt,
          raw_item: rawItem,
          metadata: { raw_item: rawItem, cursor },
        };
      });
      return request.limit ? items.slice(0, request.limit) : items;
    }

    const locators = config.base_locator ? [config.base_locator] : [];
    const items = locators.map((locator) => ({
      item_id: locator,
      locator,
      raw_item: { locator },
      metadata: { raw_item: { locator } },
    }));
    return request.limit ? items.slice(0, request.limit) : items;
  },

  async fetch(config: RegisteredSourceConfig, item: SourceDiscoveredItem): Promise<SourceFetchedItem> {
    const fetchConfig = config.fetch;
    const locator = fetchConfig?.locator_template
      ? renderTemplate(fetchConfig.locator_template, { item: item.raw_item || item, source: config })
      : item.locator;
    const body = fetchConfig?.body_template
      ? renderTemplate(fetchConfig.body_template, { item: item.raw_item || item, source: config })
      : undefined;
    const response = await requestText(config, locator, {
      method: fetchConfig?.method,
      headers: fetchConfig?.headers,
      body,
    });
    const payloadFormat = inferPayloadFormat(response.contentType, fetchConfig?.payload_format);
    const parsed = parsePayload(response.text, payloadFormat);
    return {
      title: item.locator,
      body_text: typeof parsed === "string" ? parsed : response.text,
      raw_payload: parsed,
      payload_format: payloadFormat,
      source_type: (response.contentType || "text/plain").split(";")[0].trim(),
      updated_at: response.lastModified || item.updated_at,
      sync_metadata: {
        etag: response.etag,
        upstream_updated_at: response.lastModified || item.updated_at,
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
    if (config.incremental_mode === "cursor_token") {
      const cursor = items[items.length - 1]?.metadata?.cursor;
      return {
        cursor: typeof cursor === "string" ? cursor : previous?.cursor,
        last_synced_at: previous?.last_synced_at,
        last_item_locator: previous?.last_item_locator,
      };
    }
    return {
      last_item_locator: items[items.length - 1].locator,
      last_synced_at: items[items.length - 1].updated_at || previous?.last_synced_at,
    };
  },
};
