import { getAllSettings, getSetting, setSetting } from "../storage/configStorage.js";
import type {
  RegisteredSourceConfig,
  SourceIndexRecord,
  SourceStatusRecord,
} from "./types.js";

const SOURCE_REGISTRY_PREFIX = "source_registry:";
const SOURCE_STATUS_PREFIX = "source_status:";
const SOURCE_INDEX_PREFIX = "source_index:";

function sourceKey(sourceId: string): string {
  return `${SOURCE_REGISTRY_PREFIX}${sourceId}`;
}

function sourceStatusKey(sourceId: string): string {
  return `${SOURCE_STATUS_PREFIX}${sourceId}`;
}

function sourceIndexKey(sourceId: string, sourceItemId: string): string {
  return `${SOURCE_INDEX_PREFIX}${sourceId}:${sourceItemId}`;
}

function parseJson<T>(raw: string): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function getRegisteredSource(sourceId: string): Promise<RegisteredSourceConfig | null> {
  return parseJson<RegisteredSourceConfig>(await getSetting(sourceKey(sourceId), ""));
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

export async function getSourceStatus(sourceId: string): Promise<SourceStatusRecord | null> {
  return parseJson<SourceStatusRecord>(await getSetting(sourceStatusKey(sourceId), ""));
}

export async function saveSourceStatus(status: SourceStatusRecord): Promise<void> {
  await setSetting(sourceStatusKey(status.source_id), JSON.stringify(status));
}

export async function getSourceIndexRecord(
  sourceId: string,
  sourceItemId: string
): Promise<SourceIndexRecord | null> {
  return parseJson<SourceIndexRecord>(await getSetting(sourceIndexKey(sourceId, sourceItemId), ""));
}

export async function saveSourceIndexRecord(record: SourceIndexRecord): Promise<void> {
  await setSetting(sourceIndexKey(record.source_id, record.source_item_id), JSON.stringify(record));
}

export async function listSourceIndexRecords(filters?: {
  source_id?: string;
  source_system?: string;
  project?: string;
  limit?: number;
}): Promise<SourceIndexRecord[]> {
  const settings = await getAllSettings();
  let records = Object.entries(settings)
    .filter(([key]) => key.startsWith(SOURCE_INDEX_PREFIX))
    .map(([, value]) => parseJson<SourceIndexRecord>(value))
    .filter((value): value is SourceIndexRecord => Boolean(value));

  if (filters?.source_id) {
    records = records.filter((record) => record.source_id === filters.source_id);
  }
  if (filters?.source_system) {
    records = records.filter((record) => record.source_system === filters.source_system);
  }
  if (filters?.project) {
    records = records.filter((record) => record.project === filters.project);
  }

  records.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return filters?.limit ? records.slice(0, filters.limit) : records;
}

export async function listSourceIndexRecordsByLedgerIds(
  ledgerEntryIds: string[]
): Promise<SourceIndexRecord[]> {
  if (ledgerEntryIds.length === 0) return [];
  const idSet = new Set(ledgerEntryIds);
  const settings = await getAllSettings();
  return Object.entries(settings)
    .filter(([key]) => key.startsWith(SOURCE_INDEX_PREFIX))
    .map(([, value]) => parseJson<SourceIndexRecord>(value))
    .filter((value): value is SourceIndexRecord => Boolean(value))
    .filter((record) => idSet.has(record.ledger_entry_id));
}
