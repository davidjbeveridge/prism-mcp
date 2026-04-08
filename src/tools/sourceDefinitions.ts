import { type Tool } from "@modelcontextprotocol/sdk/types.js";
import type { SourceAuthMode, SourceExecutionMode } from "../sources/types.js";

export const SOURCE_REGISTER_TOOL: Tool = {
  name: "source_register",
  description:
    "Register or update a reusable source definition for enterprise or local ingestion. " +
    "Supports HTTP API, CLI-backed, and filesystem-backed sources. " +
    "This stores source metadata and access expectations in Prism's config storage.",
  inputSchema: {
    type: "object",
    properties: {
      source_id: {
        type: "string",
        description: "Stable unique identifier for this source registration.",
      },
      connector_name: {
        type: "string",
        description: "Human-readable connector name such as confluence, google_drive, slack, jira, local_files.",
      },
      execution_mode: {
        type: "string",
        enum: ["http_api", "cli_command", "filesystem"],
        description: "How Prism accesses the source.",
      },
      auth_mode: {
        type: "string",
        enum: ["none", "token", "oauth", "session", "external_helper", "preauthenticated"],
        description: "How this source authenticates.",
      },
      description: {
        type: "string",
        description: "Optional short description of what the source contains.",
      },
      base_locator: {
        type: "string",
        description: "Optional base URL, API root, workspace URI, or other canonical locator.",
      },
      command: {
        type: "string",
        description: "Optional command used for CLI-backed sources.",
      },
      root_path: {
        type: "string",
        description: "Optional root path for filesystem-backed sources.",
      },
      default_project: {
        type: "string",
        description: "Optional default Prism project to ingest this source into.",
      },
      notes: {
        type: "string",
        description: "Optional operator notes such as IT restrictions or helper requirements.",
      },
      tags: {
        type: "array",
        items: { type: "string" },
        description: "Optional tags that describe the source.",
      },
      file_extensions: {
        type: "array",
        items: { type: "string" },
        description: "Optional file extension allowlist for filesystem-backed sources.",
      },
      disabled: {
        type: "boolean",
        description: "If true, keep the registration but mark it inactive.",
      },
      workspace_id: {
        type: "string",
        description: "Optional provenance default for workspace or tenant id.",
      },
      workspace_name: {
        type: "string",
        description: "Optional provenance default for workspace or tenant name.",
      },
      author: {
        type: "string",
        description: "Optional default author/owner hint for the source.",
      },
    },
    required: ["source_id", "connector_name", "execution_mode", "auth_mode"],
  },
};

export const SOURCE_LIST_TOOL: Tool = {
  name: "source_list",
  description:
    "List registered source definitions. " +
    "Use this to inspect available HTTP API, CLI, and filesystem source registrations before building ingestion workflows.",
  inputSchema: {
    type: "object",
    properties: {
      connector_name: {
        type: "string",
        description: "Optional connector name filter.",
      },
      execution_mode: {
        type: "string",
        enum: ["http_api", "cli_command", "filesystem"],
        description: "Optional execution mode filter.",
      },
      include_disabled: {
        type: "boolean",
        description: "If true, include disabled registrations. Default: false.",
      },
    },
  },
};

export const SOURCE_PROFILE_REGISTER_TOOL: Tool = {
  name: "source_profile_register",
  description:
    "Register or update a client-scoped source profile. " +
    "Use this when the MCP client wants to declaratively provision its own source configuration.",
  inputSchema: {
    type: "object",
    properties: {
      client_profile_id: {
        type: "string",
        description: "Stable MCP client profile id that namespaces this source configuration.",
      },
      source_id: {
        type: "string",
        description: "Stable source id within this client profile.",
      },
      connector_name: {
        type: "string",
        description: "Connector name such as local_files, generic_http, confluence, slack.",
      },
      execution_mode: {
        type: "string",
        enum: ["http_api", "cli_command", "filesystem"],
      },
      auth_mode: {
        type: "string",
        enum: ["none", "token", "oauth", "session", "external_helper", "preauthenticated"],
      },
      description: { type: "string" },
      base_locator: { type: "string" },
      command: { type: "string" },
      root_path: { type: "string" },
      default_project: { type: "string" },
      notes: { type: "string" },
      tags: { type: "array", items: { type: "string" } },
      file_extensions: { type: "array", items: { type: "string" } },
      auth_config: {
        type: "object",
        additionalProperties: { type: "string" },
        description: "Raw client-provided auth or secret material for this profile-scoped source.",
      },
      disabled: { type: "boolean" },
      workspace_id: { type: "string" },
      workspace_name: { type: "string" },
      author: { type: "string" },
    },
    required: ["client_profile_id", "source_id", "connector_name", "execution_mode", "auth_mode"],
  },
};

export const SOURCE_PROFILE_LIST_TOOL: Tool = {
  name: "source_profile_list",
  description: "List source profiles registered under a client_profile_id.",
  inputSchema: {
    type: "object",
    properties: {
      client_profile_id: { type: "string" },
      include_disabled: { type: "boolean" },
    },
    required: ["client_profile_id"],
  },
};

export const SOURCE_PROFILE_PROMOTE_TOOL: Tool = {
  name: "source_profile_promote",
  description:
    "Promote a client-scoped source profile into the shared persistent source registry.",
  inputSchema: {
    type: "object",
    properties: {
      client_profile_id: { type: "string" },
      source_id: { type: "string" },
    },
    required: ["client_profile_id", "source_id"],
  },
};

export const SOURCE_PROFILE_DELETE_TOOL: Tool = {
  name: "source_profile_delete",
  description: "Delete a client-scoped source profile from the profile registry.",
  inputSchema: {
    type: "object",
    properties: {
      client_profile_id: { type: "string" },
      source_id: { type: "string" },
    },
    required: ["client_profile_id", "source_id"],
  },
};

export const SOURCE_INGEST_TOOL: Tool = {
  name: "source_ingest",
  description:
    "Ingest explicit source items from a registered source into Prism memory. " +
    "Supports filesystem paths, HTTP locators, and adapter-native item ids.",
  inputSchema: {
    type: "object",
    properties: {
      source_id: { type: "string", description: "Registered source id to ingest from." },
      client_profile_id: { type: "string", description: "Optional client profile scope to resolve source from." },
      project: { type: "string", description: "Optional Prism project override." },
      paths: {
        type: "array",
        items: { type: "string" },
        description: "Optional explicit file paths for filesystem-backed sources.",
      },
      locators: {
        type: "array",
        items: { type: "string" },
        description: "Optional explicit locators or URLs for HTTP-backed sources.",
      },
      item_ids: {
        type: "array",
        items: { type: "string" },
        description: "Optional adapter-native item ids.",
      },
      limit: { type: "number", description: "Optional max items to ingest." },
      dry_run: { type: "boolean", description: "If true, discover and normalize without writing memory." },
    },
    required: ["source_id"],
  },
};

export const SOURCE_SYNC_TOOL: Tool = {
  name: "source_sync",
  description:
    "Run an incremental sync for a registered source using its stored checkpoint and status.",
  inputSchema: {
    type: "object",
    properties: {
      source_id: { type: "string", description: "Registered source id to sync." },
      client_profile_id: { type: "string", description: "Optional client profile scope to resolve source from." },
      project: { type: "string", description: "Optional Prism project override." },
      limit: { type: "number", description: "Optional max items to inspect during sync." },
      dry_run: { type: "boolean", description: "If true, compute sync results without writing memory." },
    },
    required: ["source_id"],
  },
};

export const SOURCE_STATUS_TOOL: Tool = {
  name: "source_status",
  description:
    "Inspect stored status for a registered source, including checkpoint, last sync result, and failures.",
  inputSchema: {
    type: "object",
    properties: {
      source_id: { type: "string", description: "Registered source id." },
      client_profile_id: { type: "string", description: "Optional client profile scope." },
    },
    required: ["source_id"],
  },
};

export const SOURCE_SEARCH_TOOL: Tool = {
  name: "source_search",
  description:
    "Search Prism memory scoped to source-ingested content, with filters for source id and source system.",
  inputSchema: {
    type: "object",
    properties: {
      source_id: { type: "string", description: "Optional source id filter." },
      client_profile_id: { type: "string", description: "Optional client profile scope." },
      source_system: { type: "string", description: "Optional source system filter." },
      project: { type: "string", description: "Optional Prism project filter." },
      query: { type: "string", description: "Optional keyword query." },
      limit: { type: "number", description: "Optional result cap." },
    },
  },
};

export function isSourceRegisterArgs(
  args: unknown
): args is {
  source_id: string;
  connector_name: string;
  execution_mode: SourceExecutionMode;
  auth_mode: SourceAuthMode;
  description?: string;
  base_locator?: string;
  command?: string;
  root_path?: string;
  default_project?: string;
  notes?: string;
  tags?: string[];
  file_extensions?: string[];
  disabled?: boolean;
  workspace_id?: string;
  workspace_name?: string;
  author?: string;
} {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;

  if (typeof a.source_id !== "string") return false;
  if (typeof a.connector_name !== "string") return false;
  if (a.execution_mode !== "http_api" && a.execution_mode !== "cli_command" && a.execution_mode !== "filesystem") return false;
  if (
    a.auth_mode !== "none" &&
    a.auth_mode !== "token" &&
    a.auth_mode !== "oauth" &&
    a.auth_mode !== "session" &&
    a.auth_mode !== "external_helper" &&
    a.auth_mode !== "preauthenticated"
  ) return false;
  if (a.description !== undefined && typeof a.description !== "string") return false;
  if (a.base_locator !== undefined && typeof a.base_locator !== "string") return false;
  if (a.command !== undefined && typeof a.command !== "string") return false;
  if (a.root_path !== undefined && typeof a.root_path !== "string") return false;
  if (a.default_project !== undefined && typeof a.default_project !== "string") return false;
  if (a.notes !== undefined && typeof a.notes !== "string") return false;
  if (a.tags !== undefined && (!Array.isArray(a.tags) || a.tags.some(v => typeof v !== "string"))) return false;
  if (a.file_extensions !== undefined && (!Array.isArray(a.file_extensions) || a.file_extensions.some(v => typeof v !== "string"))) return false;
  if (a.disabled !== undefined && typeof a.disabled !== "boolean") return false;
  if (a.workspace_id !== undefined && typeof a.workspace_id !== "string") return false;
  if (a.workspace_name !== undefined && typeof a.workspace_name !== "string") return false;
  if (a.author !== undefined && typeof a.author !== "string") return false;

  return true;
}

export function isSourceListArgs(
  args: unknown
): args is {
  connector_name?: string;
  execution_mode?: SourceExecutionMode;
  include_disabled?: boolean;
} {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;
  if (a.connector_name !== undefined && typeof a.connector_name !== "string") return false;
  if (
    a.execution_mode !== undefined &&
    a.execution_mode !== "http_api" &&
    a.execution_mode !== "cli_command" &&
    a.execution_mode !== "filesystem"
  ) return false;
  if (a.include_disabled !== undefined && typeof a.include_disabled !== "boolean") return false;
  return true;
}

export function isSourceIngestArgs(
  args: unknown
): args is {
  source_id: string;
  client_profile_id?: string;
  project?: string;
  paths?: string[];
  locators?: string[];
  item_ids?: string[];
  limit?: number;
  dry_run?: boolean;
} {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;
  if (typeof a.source_id !== "string") return false;
  if (a.client_profile_id !== undefined && typeof a.client_profile_id !== "string") return false;
  if (a.project !== undefined && typeof a.project !== "string") return false;
  if (a.paths !== undefined && (!Array.isArray(a.paths) || a.paths.some((value) => typeof value !== "string"))) return false;
  if (a.locators !== undefined && (!Array.isArray(a.locators) || a.locators.some((value) => typeof value !== "string"))) return false;
  if (a.item_ids !== undefined && (!Array.isArray(a.item_ids) || a.item_ids.some((value) => typeof value !== "string"))) return false;
  if (a.limit !== undefined && typeof a.limit !== "number") return false;
  if (a.dry_run !== undefined && typeof a.dry_run !== "boolean") return false;
  return true;
}

export function isSourceSyncArgs(
  args: unknown
): args is {
  source_id: string;
  client_profile_id?: string;
  project?: string;
  limit?: number;
  dry_run?: boolean;
} {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;
  if (typeof a.source_id !== "string") return false;
  if (a.client_profile_id !== undefined && typeof a.client_profile_id !== "string") return false;
  if (a.project !== undefined && typeof a.project !== "string") return false;
  if (a.limit !== undefined && typeof a.limit !== "number") return false;
  if (a.dry_run !== undefined && typeof a.dry_run !== "boolean") return false;
  return true;
}

export function isSourceStatusArgs(
  args: unknown
): args is { source_id: string; client_profile_id?: string } {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;
  if (typeof a.source_id !== "string") return false;
  if (a.client_profile_id !== undefined && typeof a.client_profile_id !== "string") return false;
  return true;
}

export function isSourceSearchArgs(
  args: unknown
): args is {
  client_profile_id?: string;
  source_id?: string;
  source_system?: string;
  project?: string;
  query?: string;
  limit?: number;
} {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;
  if (a.client_profile_id !== undefined && typeof a.client_profile_id !== "string") return false;
  if (a.source_id !== undefined && typeof a.source_id !== "string") return false;
  if (a.source_system !== undefined && typeof a.source_system !== "string") return false;
  if (a.project !== undefined && typeof a.project !== "string") return false;
  if (a.query !== undefined && typeof a.query !== "string") return false;
  if (a.limit !== undefined && typeof a.limit !== "number") return false;
  return true;
}

export function isSourceProfileRegisterArgs(
  args: unknown
): args is {
  client_profile_id: string;
  source_id: string;
  connector_name: string;
  execution_mode: SourceExecutionMode;
  auth_mode: SourceAuthMode;
  description?: string;
  base_locator?: string;
  command?: string;
  root_path?: string;
  default_project?: string;
  notes?: string;
  tags?: string[];
  file_extensions?: string[];
  auth_config?: Record<string, string>;
  disabled?: boolean;
  workspace_id?: string;
  workspace_name?: string;
  author?: string;
} {
  if (!isSourceRegisterArgs(args)) return false;
  const a = args as Record<string, unknown>;
  if (typeof a.client_profile_id !== "string") return false;
  if (
    a.auth_config !== undefined &&
    (typeof a.auth_config !== "object" ||
      a.auth_config === null ||
      Object.values(a.auth_config).some((value) => typeof value !== "string"))
  ) return false;
  return true;
}

export function isSourceProfileListArgs(
  args: unknown
): args is { client_profile_id: string; include_disabled?: boolean } {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;
  if (typeof a.client_profile_id !== "string") return false;
  if (a.include_disabled !== undefined && typeof a.include_disabled !== "boolean") return false;
  return true;
}

export function isSourceProfileDeleteArgs(
  args: unknown
): args is { client_profile_id: string; source_id: string } {
  if (typeof args !== "object" || args === null) return false;
  const a = args as Record<string, unknown>;
  return typeof a.client_profile_id === "string" && typeof a.source_id === "string";
}
