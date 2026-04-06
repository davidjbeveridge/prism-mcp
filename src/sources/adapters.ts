import { filesystemSourceAdapter } from "./filesystemAdapter.js";
import { genericHttpSourceAdapter } from "./genericHttpAdapter.js";
import type { SourceAdapter } from "./types.js";

const SOURCE_ADAPTERS = new Map<string, SourceAdapter>([
  [filesystemSourceAdapter.id, filesystemSourceAdapter],
  [genericHttpSourceAdapter.id, genericHttpSourceAdapter],
]);

export function resolveSourceAdapter(connectorName: string): SourceAdapter | null {
  return SOURCE_ADAPTERS.get(connectorName) || null;
}
