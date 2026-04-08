import { sourceKindForConfig } from "./declarative.js";
import { genericCliSourceAdapter } from "./cliAdapter.js";
import { filesystemSourceAdapter } from "./filesystemAdapter.js";
import { genericHttpSourceAdapter } from "./genericHttpAdapter.js";
import type { RegisteredSourceConfig, SourceAdapter } from "./types.js";

const SOURCE_ADAPTERS = new Map<string, SourceAdapter>([
  ["filesystem", filesystemSourceAdapter],
  ["http", genericHttpSourceAdapter],
  ["cli", genericCliSourceAdapter],
  [filesystemSourceAdapter.id, filesystemSourceAdapter],
  [genericHttpSourceAdapter.id, genericHttpSourceAdapter],
  [genericCliSourceAdapter.id, genericCliSourceAdapter],
]);

export function resolveSourceAdapter(config: RegisteredSourceConfig): SourceAdapter | null {
  const sourceKind = sourceKindForConfig(config);
  if (sourceKind === "mcp_bridge") return null;
  return SOURCE_ADAPTERS.get(sourceKind) || SOURCE_ADAPTERS.get(config.connector_name) || null;
}
