import {
  claimBridgeRequests,
  deleteProfileSource,
  getProfileSource,
  getProfileSourceStatus,
  getRegisteredSource,
  getSourceStatus,
  listProfileSources,
  listRegisteredSources,
  saveProfileSource,
  saveRegisteredSource,
} from "../sources/config.js";
import {
  runSourceIngestion,
  runSourcePreview,
  searchSourceRecords,
  submitSourceBridgeResult,
} from "../sources/ingestion.js";
import { executionModeForKind } from "../sources/declarative.js";
import type { RegisteredSourceConfig } from "../sources/types.js";
import {
  isSourceBridgeClaimArgs,
  isSourceBridgeSubmitArgs,
  isSourceIngestArgs,
  isSourceListArgs,
  isSourceProfileDeleteArgs,
  isSourceProfileListArgs,
  isSourceProfileRegisterArgs,
  isSourcePreviewArgs,
  isSourceRegisterArgs,
  isSourceSearchArgs,
  isSourceStatusArgs,
  isSourceSyncArgs,
} from "./sourceDefinitions.js";

function validateSourceConfig(config: RegisteredSourceConfig): void {
  switch (config.source_kind) {
    case "filesystem":
      if (!config.root_path && !config.discovery?.roots?.length && !config.discovery?.paths?.length) {
        throw new Error(`filesystem source "${config.source_id}" requires root_path, discovery.roots, or discovery.paths`);
      }
      return;
    case "http":
      if (!config.base_locator && !config.discovery?.locator_template && !config.discovery?.method) {
        throw new Error(`http source "${config.source_id}" requires base_locator or discovery request config`);
      }
      return;
    case "cli":
      if (!config.command && !config.discovery?.command && !config.fetch?.command) {
        throw new Error(`cli source "${config.source_id}" requires command, discovery.command, or fetch.command`);
      }
      return;
    case "mcp_bridge":
      if (!config.discovery?.tool_name && !config.fetch?.tool_name) {
        throw new Error(`mcp_bridge source "${config.source_id}" requires discovery.tool_name or fetch.tool_name`);
      }
      return;
    default:
      return;
  }
}

function buildRegisteredSourceConfig(
  args: {
    client_profile_id?: string;
    source_id: string;
    connector_name?: string;
    source_kind?: "filesystem" | "http" | "cli" | "mcp_bridge";
    incremental_mode?: "full_scan_dedup" | "timestamp_locator" | "cursor_token" | "none";
    execution_mode?: "http_api" | "cli_command" | "filesystem";
    auth_mode: RegisteredSourceConfig["auth_mode"];
    description?: string;
    base_locator?: string;
    command?: string;
    root_path?: string;
    default_project?: string;
    notes?: string;
    tags?: string[];
    enabled?: boolean;
    file_extensions?: string[];
    auth_config?: Record<string, string>;
    disabled?: boolean;
    workspace_id?: string;
    workspace_name?: string;
    author?: string;
    provenance_defaults?: Partial<NonNullable<RegisteredSourceConfig["provenance_defaults"]>>;
    discovery?: Record<string, unknown>;
    fetch?: Record<string, unknown>;
    normalize?: Record<string, unknown>;
    limits?: Record<string, unknown>;
    timeouts?: Record<string, unknown>;
    retry?: Record<string, unknown>;
    static_metadata?: Record<string, string>;
  },
  existing: RegisteredSourceConfig | null
): RegisteredSourceConfig {
  const now = new Date().toISOString();
  const sourceKind = args.source_kind
    || (args.execution_mode === "filesystem"
      ? "filesystem"
      : args.execution_mode === "cli_command"
        ? "cli"
        : args.connector_name === "mcp_bridge"
          ? "mcp_bridge"
          : "http");
  const connectorName = args.connector_name || sourceKind;
  const executionMode = args.execution_mode || executionModeForKind(sourceKind);
  const disabled = args.disabled ?? (args.enabled !== undefined ? !args.enabled : existing?.disabled ?? false);
  const enabled = args.enabled ?? !disabled;

  return {
    client_profile_id: args.client_profile_id,
    source_id: args.source_id,
    connector_name: connectorName,
    source_kind: sourceKind,
    incremental_mode: args.incremental_mode || (sourceKind === "mcp_bridge" ? "cursor_token" : "timestamp_locator"),
    execution_mode: executionMode,
    auth_mode: args.auth_mode,
    description: args.description,
    base_locator: args.base_locator,
    command: args.command,
    root_path: args.root_path,
    default_project: args.default_project,
    notes: args.notes,
    tags: args.tags ?? [],
    enabled,
    file_extensions: args.file_extensions,
    auth_config: args.auth_config,
    disabled,
    discovery: args.discovery as RegisteredSourceConfig["discovery"],
    fetch: args.fetch as RegisteredSourceConfig["fetch"],
    normalize: args.normalize as RegisteredSourceConfig["normalize"],
    limits: args.limits as RegisteredSourceConfig["limits"],
    timeouts: args.timeouts as RegisteredSourceConfig["timeouts"],
    retry: args.retry as RegisteredSourceConfig["retry"],
    static_metadata: args.static_metadata,
    added_at: existing?.added_at ?? now,
    updated_at: now,
    provenance_defaults: {
      ...(existing?.provenance_defaults || {}),
      workspace_id: args.workspace_id,
      workspace_name: args.workspace_name,
      author: args.author,
      ...(args.provenance_defaults || {}),
      system: connectorName,
      retrieval_mode: executionMode,
    },
  };
}

export async function sourceRegisterHandler(args: unknown) {
  if (!isSourceRegisterArgs(args)) {
    throw new Error("Invalid arguments for source_register");
  }

  const existing = await getRegisteredSource(args.source_id);
  const config = buildRegisteredSourceConfig(args, existing);
  validateSourceConfig(config);

  await saveRegisteredSource(config);

  return {
    content: [{
      type: "text",
      text:
        `✅ Source ${existing ? "updated" : "registered"}: \`${config.source_id}\`\n` +
        `Connector: ${config.connector_name}\n` +
        `Kind: ${config.source_kind}\n` +
        `Mode: ${config.execution_mode}\n` +
        `Auth: ${config.auth_mode}\n` +
        (config.default_project ? `Default project: ${config.default_project}\n` : "") +
        (config.base_locator ? `Locator: ${config.base_locator}\n` : "") +
        (config.command ? `Command: ${config.command}\n` : "") +
        (config.root_path ? `Root path: ${config.root_path}\n` : "") +
        (config.disabled ? `Status: disabled\n` : `Status: active\n`) +
        (config.notes ? `Notes: ${config.notes}\n` : ""),
    }],
    isError: false,
  };
}

export async function sourceListHandler(args: unknown) {
  if (!isSourceListArgs(args)) {
    throw new Error("Invalid arguments for source_list");
  }

  const { connector_name, execution_mode, include_disabled = false } = args;
  let sources = await listRegisteredSources();

  if (!include_disabled) {
    sources = sources.filter(source => !source.disabled);
  }
  if (connector_name) {
    sources = sources.filter(source => source.connector_name === connector_name);
  }
  if ((args as { source_kind?: string }).source_kind) {
    sources = sources.filter(source => source.source_kind === (args as { source_kind?: string }).source_kind);
  }
  if (execution_mode) {
    sources = sources.filter(source => source.execution_mode === execution_mode);
  }

  if (sources.length === 0) {
    return {
      content: [{
        type: "text",
        text: "No registered sources matched the requested filters.",
      }],
      isError: false,
    };
  }

  return {
    content: [{
      type: "text",
      text: `🗂️ Registered sources (${sources.length})\n\n${JSON.stringify(sources, null, 2)}`,
    }],
    isError: false,
  };
}

export async function sourceProfileRegisterHandler(args: unknown) {
  if (!isSourceProfileRegisterArgs(args)) {
    throw new Error("Invalid arguments for source_profile_register");
  }

  const existing = await getProfileSource(args.client_profile_id, args.source_id);
  const config = buildRegisteredSourceConfig(args, existing);
  validateSourceConfig(config);

  await saveProfileSource(config);

  return {
    content: [{
      type: "text",
      text:
        `✅ Client source profile ${existing ? "updated" : "registered"}: \`${args.client_profile_id}/${config.source_id}\`\n` +
        `Connector: ${config.connector_name}\n` +
        `Kind: ${config.source_kind}\n` +
        `Mode: ${config.execution_mode}\n` +
        `Auth: ${config.auth_mode}\n`,
    }],
    isError: false,
  };
}

export async function sourceProfileListHandler(args: unknown) {
  if (!isSourceProfileListArgs(args)) {
    throw new Error("Invalid arguments for source_profile_list");
  }

  let profiles = await listProfileSources(args.client_profile_id);
  if (!args.include_disabled) {
    profiles = profiles.filter((profile) => !profile.disabled);
  }

  return {
    content: [{
      type: "text",
      text: profiles.length > 0
        ? `🗂️ Client source profiles (${profiles.length})\n\n${JSON.stringify(profiles, null, 2)}`
        : `No source profiles found for "${args.client_profile_id}".`,
    }],
    isError: false,
  };
}

export async function sourceProfilePromoteHandler(args: unknown) {
  if (!isSourceProfileDeleteArgs(args)) {
    throw new Error("Invalid arguments for source_profile_promote");
  }

  const profile = await getProfileSource(args.client_profile_id, args.source_id);
  if (!profile) {
    return {
      content: [{ type: "text", text: `No client source profile found for "${args.client_profile_id}/${args.source_id}".` }],
      isError: true,
    };
  }

  const promoted: RegisteredSourceConfig = {
    ...profile,
    client_profile_id: undefined,
  };
  await saveRegisteredSource(promoted);

  return {
    content: [{
      type: "text",
      text: `📤 Promoted client source profile \`${args.client_profile_id}/${args.source_id}\` into the shared source registry.`,
    }],
    isError: false,
  };
}

export async function sourceProfileDeleteHandler(args: unknown) {
  if (!isSourceProfileDeleteArgs(args)) {
    throw new Error("Invalid arguments for source_profile_delete");
  }

  await deleteProfileSource(args.client_profile_id, args.source_id);
  return {
    content: [{
      type: "text",
      text: `🗑️ Deleted client source profile \`${args.client_profile_id}/${args.source_id}\`.`,
    }],
    isError: false,
  };
}

export async function sourceIngestHandler(args: unknown) {
  if (!isSourceIngestArgs(args)) {
    throw new Error("Invalid arguments for source_ingest");
  }

  const result = await runSourceIngestion({
    ...args,
    mode: "ingest",
  });

  return {
    content: [{
      type: "text",
      text:
        `📥 Source ingest complete for \`${result.source_id}\`\n` +
        (result.client_profile_id ? `client_profile_id=${result.client_profile_id}\n` : "") +
        (result.source_kind ? `source_kind=${result.source_kind}\n` : "") +
        `project=${result.project}\n` +
        `discovered=${result.discovered} fetched=${result.fetched} ingested=${result.ingested} skipped=${result.skipped} queued=${result.queued || 0}\n` +
        `dry_run=${result.dry_run}`,
    }],
    isError: false,
  };
}

export async function sourceSyncHandler(args: unknown) {
  if (!isSourceSyncArgs(args)) {
    throw new Error("Invalid arguments for source_sync");
  }

  const result = await runSourceIngestion({
    ...args,
    mode: "sync",
  });

  return {
    content: [{
      type: "text",
      text:
        `🔄 Source sync complete for \`${result.source_id}\`\n` +
        (result.client_profile_id ? `client_profile_id=${result.client_profile_id}\n` : "") +
        (result.source_kind ? `source_kind=${result.source_kind}\n` : "") +
        `project=${result.project}\n` +
        `discovered=${result.discovered} fetched=${result.fetched} ingested=${result.ingested} skipped=${result.skipped} queued=${result.queued || 0}\n` +
        `dry_run=${result.dry_run}`,
    }],
    isError: false,
  };
}

export async function sourceStatusHandler(args: unknown) {
  if (!isSourceStatusArgs(args)) {
    throw new Error("Invalid arguments for source_status");
  }

  const status = args.client_profile_id
    ? await getProfileSourceStatus(args.client_profile_id, args.source_id)
    : await getSourceStatus(args.source_id);
  if (!status) {
    return {
      content: [{
        type: "text",
        text: `No source status found for "${args.source_id}".`,
      }],
      isError: false,
    };
  }

  return {
    content: [{
      type: "text",
      text: `📊 Source status for \`${args.source_id}\`${args.client_profile_id ? ` (${args.client_profile_id})` : ""}\n\n${JSON.stringify(status, null, 2)}`,
    }],
    isError: false,
  };
}

export async function sourcePreviewHandler(args: unknown) {
  if (!isSourcePreviewArgs(args)) {
    throw new Error("Invalid arguments for source_preview");
  }

  const result = await runSourcePreview(args);
  return {
    content: [{
      type: "text",
      text: `🧪 Source preview for \`${result.source_id}\`\n\n${JSON.stringify(result, null, 2)}`,
    }],
    isError: false,
  };
}

export async function sourceBridgeClaimHandler(args: unknown) {
  if (!isSourceBridgeClaimArgs(args)) {
    throw new Error("Invalid arguments for source_bridge_claim");
  }

  const requests = await claimBridgeRequests(args);
  return {
    content: [{
      type: "text",
      text: requests.length > 0
        ? `📮 Claimed bridge requests (${requests.length})\n\n${JSON.stringify(requests, null, 2)}`
        : "No pending bridge requests matched the requested filters.",
    }],
    isError: false,
  };
}

export async function sourceBridgeSubmitHandler(args: unknown) {
  if (!isSourceBridgeSubmitArgs(args)) {
    throw new Error("Invalid arguments for source_bridge_submit");
  }

  const result = await submitSourceBridgeResult({
    request_id: args.request_id,
    payload: args.payload,
    payload_format: args.payload_format,
    documents: args.documents as any,
    error: args.error,
  });
  return {
    content: [{
      type: "text",
      text: `📬 Bridge result processed for \`${result.request_id}\`\n\n${JSON.stringify(result, null, 2)}`,
    }],
    isError: false,
  };
}

export async function sourceSearchHandler(args: unknown) {
  if (!isSourceSearchArgs(args)) {
    throw new Error("Invalid arguments for source_search");
  }

  const results = await searchSourceRecords(args);
  if (results.count === 0) {
    return {
      content: [{
        type: "text",
        text: "No source-backed memory matched the requested filters.",
      }],
      isError: false,
    };
  }

  return {
    content: [{
      type: "text",
      text: `🔎 Source-backed memory results (${results.count})\n\n${JSON.stringify(results.results, null, 2)}`,
    }],
    isError: false,
  };
}
