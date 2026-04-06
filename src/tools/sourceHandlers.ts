import { getRegisteredSource, listRegisteredSources, saveRegisteredSource } from "../sources/config.js";
import type { RegisteredSourceConfig } from "../sources/types.js";
import { isSourceListArgs, isSourceRegisterArgs } from "./sourceDefinitions.js";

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
