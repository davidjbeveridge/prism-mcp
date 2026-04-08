import { getAllSettings, getSetting, setSetting } from "../storage/configStorage.js";

const DURABLE_MEMORY_PREFIX = "durable_memory:";

type DurableMemoryRecord = {
  entry_ids: string[];
  updated_at: string;
};

function projectKey(project: string): string {
  return `${DURABLE_MEMORY_PREFIX}${project}`;
}

function parseRecord(raw: string): DurableMemoryRecord {
  if (!raw) {
    return { entry_ids: [], updated_at: new Date(0).toISOString() };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<DurableMemoryRecord>;
    return {
      entry_ids: Array.isArray(parsed.entry_ids)
        ? parsed.entry_ids.filter((value): value is string => typeof value === "string")
        : [],
      updated_at: typeof parsed.updated_at === "string"
        ? parsed.updated_at
        : new Date(0).toISOString(),
    };
  } catch {
    return { entry_ids: [], updated_at: new Date(0).toISOString() };
  }
}

async function saveProjectRecord(project: string, record: DurableMemoryRecord): Promise<void> {
  await setSetting(projectKey(project), JSON.stringify(record));
}

export async function listDurableMemoryIds(project?: string): Promise<string[]> {
  if (project) {
    const raw = await getSetting(projectKey(project), "");
    return parseRecord(raw).entry_ids;
  }

  const settings = await getAllSettings();
  return Object.entries(settings)
    .filter(([key]) => key.startsWith(DURABLE_MEMORY_PREFIX))
    .flatMap(([, value]) => parseRecord(value).entry_ids);
}

export async function listDurableMemoryRecords(project?: string): Promise<Record<string, DurableMemoryRecord>> {
  if (project) {
    const raw = await getSetting(projectKey(project), "");
    return { [project]: parseRecord(raw) };
  }

  const settings = await getAllSettings();
  return Object.entries(settings)
    .filter(([key]) => key.startsWith(DURABLE_MEMORY_PREFIX))
    .reduce<Record<string, DurableMemoryRecord>>((acc, [key, value]) => {
      acc[key.slice(DURABLE_MEMORY_PREFIX.length)] = parseRecord(value);
      return acc;
    }, {});
}

export async function pinDurableMemory(project: string, entryId: string): Promise<boolean> {
  const raw = await getSetting(projectKey(project), "");
  const record = parseRecord(raw);

  if (record.entry_ids.includes(entryId)) {
    return false;
  }

  record.entry_ids.push(entryId);
  record.updated_at = new Date().toISOString();
  await saveProjectRecord(project, record);
  return true;
}

export async function unpinDurableMemory(project: string, entryId: string): Promise<boolean> {
  const raw = await getSetting(projectKey(project), "");
  const record = parseRecord(raw);
  const nextIds = record.entry_ids.filter((id) => id !== entryId);

  if (nextIds.length === record.entry_ids.length) {
    return false;
  }

  record.entry_ids = nextIds;
  record.updated_at = new Date().toISOString();
  await saveProjectRecord(project, record);
  return true;
}
