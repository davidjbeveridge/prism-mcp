import { getAllSettings, getSetting, setSetting } from "../storage/configStorage.js";
import type { RegisteredSourceConfig } from "./types.js";

const SOURCE_REGISTRY_PREFIX = "source_registry:";

function sourceKey(sourceId: string): string {
  return `${SOURCE_REGISTRY_PREFIX}${sourceId}`;
}

export async function getRegisteredSource(sourceId: string): Promise<RegisteredSourceConfig | null> {
  const raw = await getSetting(sourceKey(sourceId), "");
  if (!raw) return null;

  try {
    return JSON.parse(raw) as RegisteredSourceConfig;
  } catch {
    return null;
  }
}

export async function saveRegisteredSource(config: RegisteredSourceConfig): Promise<void> {
  await setSetting(sourceKey(config.source_id), JSON.stringify(config));
}

export async function listRegisteredSources(): Promise<RegisteredSourceConfig[]> {
  const settings = await getAllSettings();
  const sources: RegisteredSourceConfig[] = [];

  for (const [key, value] of Object.entries(settings)) {
    if (!key.startsWith(SOURCE_REGISTRY_PREFIX)) continue;
    try {
      sources.push(JSON.parse(value) as RegisteredSourceConfig);
    } catch {
      // Skip malformed entries to keep the registry readable.
    }
  }

  return sources.sort((a, b) => a.source_id.localeCompare(b.source_id));
}
