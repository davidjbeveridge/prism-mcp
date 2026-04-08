import type {
  NormalizedSourceDocument,
  RegisteredSourceConfig,
  SourceDiscoveredItem,
  SourceExecutionMode,
  SourceFetchedItem,
  SourceKind,
  SourcePayloadFormat,
} from "./types.js";

type TemplateContext = {
  item?: unknown;
  fetch?: unknown;
  checkpoint?: unknown;
  source?: unknown;
};

const TEMPLATE_PREFIXES = ["item.", "fetch.", "checkpoint.", "source."] as const;

function toStringValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function getPathValue(value: unknown, path?: string): unknown {
  if (!path) return value;
  const segments = path
    .split(".")
    .map((segment) => segment.trim())
    .filter(Boolean);

  let current: unknown = value;
  for (const segment of segments) {
    if (current === undefined || current === null) return undefined;
    if (Array.isArray(current) && /^\d+$/.test(segment)) {
      current = current[Number(segment)];
      continue;
    }
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

export function renderTemplate(template: string, context: TemplateContext): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, rawPath: string) => {
    const value = getPathValue(context, rawPath.trim());
    return toStringValue(value);
  });
}

export function parsePayload(payload: string, format: SourcePayloadFormat): unknown {
  if (format === "text") return payload;
  if (format === "json") return JSON.parse(payload);
  return payload
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

export function payloadToArray(payload: unknown, arrayPath?: string): unknown[] {
  const extracted = arrayPath ? getPathValue(payload, arrayPath) : payload;
  if (Array.isArray(extracted)) return extracted;
  if (extracted === undefined || extracted === null) return [];
  return [extracted];
}

export function buildDiscoveredItemsFromPayload(
  config: RegisteredSourceConfig,
  payload: unknown,
  arrayPath?: string
): SourceDiscoveredItem[] {
  const normalize = config.normalize;
  return payloadToArray(payload, arrayPath).map((rawItem, index) => {
    const record = typeof rawItem === "object" && rawItem !== null ? rawItem as Record<string, unknown> : {};
    const itemId = normalize?.source_item_id_path
      ? toStringValue(getPathValue(rawItem, normalize.source_item_id_path))
      : typeof record.id === "string"
        ? record.id
        : typeof record.source_item_id === "string"
          ? record.source_item_id
          : `${config.source_id}:${index}`;
    const locator = normalize?.locator_path
      ? toStringValue(getPathValue(rawItem, normalize.locator_path))
      : typeof record.locator === "string"
        ? record.locator
        : typeof record.url === "string"
          ? record.url
          : itemId;
    const updatedAt = normalize?.updated_at_path
      ? toStringValue(getPathValue(rawItem, normalize.updated_at_path))
      : typeof record.updated_at === "string"
        ? record.updated_at
        : typeof record.updatedAt === "string"
          ? record.updatedAt
          : undefined;

    return {
      item_id: itemId,
      locator,
      updated_at: updatedAt,
      raw_item: rawItem,
      metadata: {
        raw_item: rawItem,
      },
    };
  });
}

export function sourceKindForConfig(config: RegisteredSourceConfig): SourceKind {
  if (config.source_kind) return config.source_kind;
  if (config.connector_name === "mcp_bridge") return "mcp_bridge";
  if (config.connector_name === "generic_http") return "http";
  if (config.connector_name === "local_files") return "filesystem";
  if (config.connector_name === "generic_cli") return "cli";
  if (config.execution_mode === "filesystem") return "filesystem";
  if (config.execution_mode === "cli_command") return "cli";
  return "http";
}

export function executionModeForKind(kind: SourceKind): SourceExecutionMode {
  switch (kind) {
    case "filesystem":
      return "filesystem";
    case "cli":
      return "cli_command";
    case "http":
    case "mcp_bridge":
      return "http_api";
  }
}

export function isSourceEnabled(config: RegisteredSourceConfig): boolean {
  if (config.enabled === false) return false;
  return !config.disabled;
}

function asStringArray(value: unknown): string[] | undefined {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item : toStringValue(item)))
      .filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return undefined;
}

function resolveField(
  path: string | undefined,
  template: string | undefined,
  context: TemplateContext,
  fallback?: string
): string | undefined {
  if (template) return renderTemplate(template, context);
  if (path) {
    let value: unknown;
    if (TEMPLATE_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      value = getPathValue(context, path);
    } else {
      value =
        getPathValue(context.fetch, path) ??
        getPathValue(context.item, path) ??
        getPathValue(context.source, path) ??
        getPathValue(context, path);
    }
    if (value !== undefined && value !== null) {
      return toStringValue(value);
    }
  }
  return fallback;
}

export function buildNormalizedSourceDocument(
  config: RegisteredSourceConfig,
  item: SourceDiscoveredItem,
  fetched: SourceFetchedItem,
  projectOverride?: string
): NormalizedSourceDocument {
  const now = new Date().toISOString();
  const sourceKind = sourceKindForConfig(config);
  const rawItem = item.raw_item ?? item.metadata?.raw_item ?? item;
  const rawFetch = fetched.raw_payload ?? fetched;
  const context: TemplateContext = {
    item: rawItem,
    fetch: rawFetch,
    source: config,
  };
  const normalize = config.normalize;

  const sourceType =
    normalize?.source_type ||
    resolveField(undefined, undefined, context, fetched.source_type) ||
    "text/plain";
  const sourceItemId =
    resolveField(normalize?.source_item_id_path, normalize?.source_item_id_template, context, item.item_id) ||
    item.item_id;
  const locator =
    resolveField(normalize?.locator_path, normalize?.locator_template, context, item.locator) ||
    item.locator;
  const title =
    resolveField(normalize?.title_path, normalize?.title_template, context, fetched.title) ||
    fetched.title ||
    item.locator;
  const bodyText =
    resolveField(normalize?.body_path, normalize?.body_template, context, fetched.body_text) ||
    fetched.body_text ||
    (typeof rawFetch === "string" ? rawFetch : toStringValue(rawFetch));
  const createdAt =
    resolveField(normalize?.created_at_path, undefined, context, fetched.created_at || item.updated_at || now) ||
    now;
  const updatedAt =
    resolveField(normalize?.updated_at_path, undefined, context, fetched.updated_at || item.updated_at || now) ||
    now;
  const author =
    resolveField(normalize?.author_path, undefined, context, fetched.provenance?.author || config.provenance_defaults?.author);
  const editor =
    resolveField(normalize?.editor_path, undefined, context, fetched.provenance?.editor || config.provenance_defaults?.editor);
  const tags =
    asStringArray(
      normalize?.tags_path
        ? (
            TEMPLATE_PREFIXES.some((prefix) => normalize.tags_path!.startsWith(prefix))
              ? getPathValue(context, normalize.tags_path)
              : getPathValue(context.fetch, normalize.tags_path) ??
                getPathValue(context.item, normalize.tags_path) ??
                getPathValue(context.source, normalize.tags_path) ??
                getPathValue(context, normalize.tags_path)
          )
        : undefined
    ) ||
    fetched.tags ||
    config.tags ||
    [];

  const metadata: Record<string, unknown> = {
    ...(config.static_metadata || {}),
    ...(fetched.provenance?.metadata || {}),
  };
  for (const [key, path] of Object.entries(normalize?.metadata_paths || {})) {
    metadata[key] =
      TEMPLATE_PREFIXES.some((prefix) => path.startsWith(prefix))
        ? getPathValue(context, path)
        : getPathValue(context.fetch, path) ??
          getPathValue(context.item, path) ??
          getPathValue(context.source, path) ??
          getPathValue(context, path);
  }

  return {
    source_id: config.source_id,
    source_item_id: sourceItemId,
    source_system: config.connector_name,
    source_type: sourceType,
    project: projectOverride || config.default_project || config.source_id,
    title,
    body_text: bodyText,
    locator,
    created_at: createdAt,
    updated_at: updatedAt,
    retrieved_at: now,
    tags,
    provenance: {
      system: config.connector_name,
      source_type: sourceType,
      locator,
      workspace_id: config.provenance_defaults?.workspace_id,
      workspace_name: config.provenance_defaults?.workspace_name,
      author,
      editor,
      retrieval_mode: executionModeForKind(sourceKind),
      metadata,
    },
    sync_metadata: {
      ...(fetched.sync_metadata || {}),
      upstream_updated_at: updatedAt,
      retrieved_at: now,
    },
  };
}
