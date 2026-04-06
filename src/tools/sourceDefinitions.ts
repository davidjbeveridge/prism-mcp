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
