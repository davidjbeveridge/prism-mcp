import { execFile } from "node:child_process";
import type {
  RegisteredSourceConfig,
  SourceAdapter,
  SourceDiscoveryRequest,
  SourceFetchedItem,
} from "./types.js";
import {
  buildNormalizedSourceDocument,
  getPathValue,
  parsePayload,
  payloadToArray,
  renderTemplate,
} from "./declarative.js";

async function execFileWithPromise(
  command: string,
  args: string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    timeout: number;
    maxBuffer: number;
  }
) {
  return await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({
        stdout: stdout ?? "",
        stderr: stderr ?? "",
      });
    });
  });
}

async function runCommand(
  config: RegisteredSourceConfig,
  command: string,
  args: string[],
  options?: {
    cwd?: string;
    env?: Record<string, string>;
    payload_format?: "text" | "json" | "jsonl";
  }
) {
  const timeout = config.timeouts?.command_ms || 10_000;
  const attempts = Math.max(1, config.retry?.max_attempts || 1);
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const { stdout, stderr } = await execFileWithPromise(command, args, {
        cwd: options?.cwd,
        env: {
          ...process.env,
          ...(options?.env || {}),
        },
        timeout,
        maxBuffer: 8 * 1024 * 1024,
      });
      return {
        stdout,
        stderr,
        parsed: parsePayload(stdout, options?.payload_format || "text"),
      };
    } catch (error) {
      lastError = error;
      if (attempt === attempts) throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export const genericCliSourceAdapter: SourceAdapter = {
  id: "generic_cli",
  source_kind: "cli",
  execution_mode: "cli_command",

  async discover(config, request) {
    const discovery = config.discovery;
    const command = discovery?.command || config.command;
    if (!command) {
      return [];
    }
    const args = (discovery?.args || []).map((value) =>
      renderTemplate(value, {
        checkpoint: request.checkpoint,
        source: config,
      })
    );
    const env = Object.fromEntries(
      Object.entries(discovery?.env || {}).map(([key, value]) => [
        key,
        renderTemplate(value, {
          checkpoint: request.checkpoint,
          source: config,
        }),
      ])
    );
    const result = await runCommand(config, command, args, {
      cwd: discovery?.cwd,
      env,
      payload_format: discovery?.payload_format,
    });
    const cursor = discovery?.cursor_path
      ? getPathValue(result.parsed, discovery.cursor_path)
      : (typeof result.parsed === "object" && result.parsed !== null
        ? (result.parsed as Record<string, unknown>).cursor ?? (result.parsed as Record<string, unknown>).next_cursor
        : undefined);

    const items = payloadToArray(result.parsed, discovery?.array_path).map((rawItem, index) => {
      const record = typeof rawItem === "object" && rawItem !== null ? rawItem as Record<string, unknown> : {};
      return {
        item_id: typeof record.id === "string"
          ? record.id
          : typeof record.source_item_id === "string"
            ? record.source_item_id
            : `${config.source_id}:${index}`,
        locator: typeof record.locator === "string"
          ? record.locator
          : typeof record.url === "string"
            ? record.url
            : command,
        updated_at: typeof record.updated_at === "string"
          ? record.updated_at
          : typeof record.updatedAt === "string"
            ? record.updatedAt
            : undefined,
        raw_item: rawItem,
        metadata: {
          raw_item: rawItem,
          stderr: result.stderr,
          cursor,
        },
      };
    });
    return request.limit ? items.slice(0, request.limit) : items;
  },

  async fetch(config, item): Promise<SourceFetchedItem> {
    const fetchConfig = config.fetch;
    if (!fetchConfig?.command && !config.command) {
      return {
        title: item.locator,
        body_text: typeof item.raw_item === "string" ? item.raw_item : JSON.stringify(item.raw_item || item),
        raw_payload: item.raw_item || item,
        payload_format: "json",
        updated_at: item.updated_at,
      };
    }

    const command = fetchConfig?.command || config.command;
    if (!command) {
      throw new Error(`No CLI command configured for source "${config.source_id}"`);
    }
    const args = (fetchConfig?.args || []).map((value) =>
      renderTemplate(value, {
        item: item.raw_item || item,
        source: config,
      })
    );
    const env = Object.fromEntries(
      Object.entries(fetchConfig?.env || {}).map(([key, value]) => [
        key,
        renderTemplate(value, {
          item: item.raw_item || item,
          source: config,
        }),
      ])
    );
    const result = await runCommand(config, command, args, {
      cwd: fetchConfig?.cwd,
      env,
      payload_format: fetchConfig?.payload_format,
    });
    return {
      title: item.locator,
      body_text: typeof result.parsed === "string" ? result.parsed : result.stdout,
      raw_payload: result.parsed,
      payload_format: fetchConfig?.payload_format || "text",
      updated_at: item.updated_at,
      provenance: {
        metadata: {
          stderr: result.stderr,
        },
      },
    };
  },

  async normalize(config, item, fetched, projectOverride) {
    return buildNormalizedSourceDocument(config, item, fetched, projectOverride);
  },

  buildCheckpoint(config, items, previous) {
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
    const latest = items.reduce((acc, item) => {
      const updated = item.updated_at || "";
      const bestUpdated = acc.updated_at || "";
      if (updated > bestUpdated) return item;
      if (updated === bestUpdated && item.locator > acc.locator) return item;
      return acc;
    }, items[0]);

    return {
      cursor: previous?.cursor,
      last_synced_at: latest.updated_at || previous?.last_synced_at,
      last_item_locator: latest.locator,
    };
  },
};
