import {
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
import { runSourceIngestion, searchSourceRecords } from "../sources/ingestion.js";
import type { RegisteredSourceConfig } from "../sources/types.js";
import {
  isSourceIngestArgs,
  isSourceListArgs,
  isSourceProfileDeleteArgs,
  isSourceProfileListArgs,
  isSourceProfileRegisterArgs,
  isSourceRegisterArgs,
  isSourceSearchArgs,
  isSourceStatusArgs,
  isSourceSyncArgs,
} from "./sourceDefinitions.js";

export async function sourceRegisterHandler(args: unknown) {
  if (!isSourceRegisterArgs(args)) {
    throw new Error("Invalid arguments for source_register");
  }

  const existing = await getRegisteredSource(args.source_id);
  const now = new Date().toISOString();

  const config: RegisteredSourceConfig = {
    source_id: args.source_id,
    connector_name: args.connector_name,
    execution_mode: args.execution_mode,
    auth_mode: args.auth_mode,
    description: args.description,
    base_locator: args.base_locator,
    command: args.command,
    root_path: args.root_path,
    default_project: args.default_project,
    notes: args.notes,
    tags: args.tags ?? [],
    file_extensions: args.file_extensions,
    disabled: args.disabled ?? false,
    added_at: existing?.added_at ?? now,
    updated_at: now,
    provenance_defaults: {
      system: args.connector_name,
      workspace_id: args.workspace_id,
      workspace_name: args.workspace_name,
      author: args.author,
      retrieval_mode: args.execution_mode,
    },
  };

  await saveRegisteredSource(config);

  return {
    content: [{
      type: "text",
      text:
        `✅ Source ${existing ? "updated" : "registered"}: \`${config.source_id}\`\n` +
        `Connector: ${config.connector_name}\n` +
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
  const now = new Date().toISOString();

  const config: RegisteredSourceConfig = {
    client_profile_id: args.client_profile_id,
    source_id: args.source_id,
    connector_name: args.connector_name,
    execution_mode: args.execution_mode,
    auth_mode: args.auth_mode,
    description: args.description,
    base_locator: args.base_locator,
    command: args.command,
    root_path: args.root_path,
    default_project: args.default_project,
    notes: args.notes,
    tags: args.tags ?? [],
    file_extensions: args.file_extensions,
    auth_config: args.auth_config,
    disabled: args.disabled ?? false,
    added_at: existing?.added_at ?? now,
    updated_at: now,
    provenance_defaults: {
      system: args.connector_name,
      workspace_id: args.workspace_id,
      workspace_name: args.workspace_name,
      author: args.author,
      retrieval_mode: args.execution_mode,
    },
  };

  await saveProfileSource(config);

  return {
    content: [{
      type: "text",
      text:
        `✅ Client source profile ${existing ? "updated" : "registered"}: \`${args.client_profile_id}/${config.source_id}\`\n` +
        `Connector: ${config.connector_name}\n` +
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
        `project=${result.project}\n` +
        `discovered=${result.discovered} fetched=${result.fetched} ingested=${result.ingested} skipped=${result.skipped}\n` +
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
        `project=${result.project}\n` +
        `discovered=${result.discovered} fetched=${result.fetched} ingested=${result.ingested} skipped=${result.skipped}\n` +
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
