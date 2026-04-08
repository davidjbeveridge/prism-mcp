import { getAllSettings, getSetting, setSetting } from "../storage/configStorage.js";
import type {
  BridgeRequestRecord,
  BridgeResultRecord,
  RegisteredSourceConfig,
  SourceConfigLookup,
  SourceIndexRecord,
  SourceStatusRecord,
} from "./types.js";

const SOURCE_REGISTRY_PREFIX = "source_registry:";
const SOURCE_STATUS_PREFIX = "source_status:";
const SOURCE_INDEX_PREFIX = "source_index:";
const SOURCE_PROFILE_PREFIX = "source_profile:";
const SOURCE_PROFILE_STATUS_PREFIX = "source_profile_status:";
const SOURCE_PROFILE_INDEX_PREFIX = "source_profile_index:";
const SOURCE_BRIDGE_REQUEST_PREFIX = "source_bridge_request:";
const SOURCE_BRIDGE_RESULT_PREFIX = "source_bridge_result:";

function sourceKey(sourceId: string): string {
  return `${SOURCE_REGISTRY_PREFIX}${sourceId}`;
}

function sourceStatusKey(sourceId: string): string {
  return `${SOURCE_STATUS_PREFIX}${sourceId}`;
}

function sourceIndexKey(sourceId: string, sourceItemId: string): string {
  return `${SOURCE_INDEX_PREFIX}${sourceId}:${sourceItemId}`;
}

function profileSourceKey(clientProfileId: string, sourceId: string): string {
  return `${SOURCE_PROFILE_PREFIX}${clientProfileId}:${sourceId}`;
}

function profileSourceStatusKey(clientProfileId: string, sourceId: string): string {
  return `${SOURCE_PROFILE_STATUS_PREFIX}${clientProfileId}:${sourceId}`;
}

function profileSourceIndexKey(clientProfileId: string, sourceId: string, sourceItemId: string): string {
  return `${SOURCE_PROFILE_INDEX_PREFIX}${clientProfileId}:${sourceId}:${sourceItemId}`;
}

function bridgeRequestKey(requestId: string, clientProfileId?: string, sourceId?: string): string {
  const scope = clientProfileId || "shared";
  const source = sourceId || "unknown";
  return `${SOURCE_BRIDGE_REQUEST_PREFIX}${scope}:${source}:${requestId}`;
}

function bridgeResultKey(requestId: string, clientProfileId?: string, sourceId?: string): string {
  const scope = clientProfileId || "shared";
  const source = sourceId || "unknown";
  return `${SOURCE_BRIDGE_RESULT_PREFIX}${scope}:${source}:${requestId}`;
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
  const key = status.client_profile_id
    ? profileSourceStatusKey(status.client_profile_id, status.source_id)
    : sourceStatusKey(status.source_id);
  await setSetting(key, JSON.stringify(status));
}

export async function getSourceIndexRecord(
  sourceId: string,
  sourceItemId: string,
  clientProfileId?: string
): Promise<SourceIndexRecord | null> {
  const key = clientProfileId
    ? profileSourceIndexKey(clientProfileId, sourceId, sourceItemId)
    : sourceIndexKey(sourceId, sourceItemId);
  return parseJson<SourceIndexRecord>(await getSetting(key, ""));
}

export async function saveSourceIndexRecord(record: SourceIndexRecord): Promise<void> {
  const key = record.client_profile_id
    ? profileSourceIndexKey(record.client_profile_id, record.source_id, record.source_item_id)
    : sourceIndexKey(record.source_id, record.source_item_id);
  await setSetting(key, JSON.stringify(record));
}

export async function listSourceIndexRecords(filters?: {
  client_profile_id?: string;
  source_id?: string;
  source_system?: string;
  project?: string;
  limit?: number;
}): Promise<SourceIndexRecord[]> {
  const settings = await getAllSettings();
  let records = Object.entries(settings)
    .filter(([key]) =>
      filters?.client_profile_id
        ? key.startsWith(SOURCE_PROFILE_INDEX_PREFIX)
        : key.startsWith(SOURCE_INDEX_PREFIX)
    )
    .map(([, value]) => parseJson<SourceIndexRecord>(value))
    .filter((value): value is SourceIndexRecord => Boolean(value));

  if (filters?.client_profile_id) {
    records = records.filter((record) => record.client_profile_id === filters.client_profile_id);
  }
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

export async function listAllSourceIndexRecords(filters?: {
  source_id?: string;
  source_system?: string;
  project?: string;
  limit?: number;
}): Promise<SourceIndexRecord[]> {
  const settings = await getAllSettings();
  let records = Object.entries(settings)
    .filter(([key]) => key.startsWith(SOURCE_INDEX_PREFIX) || key.startsWith(SOURCE_PROFILE_INDEX_PREFIX))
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
  ledgerEntryIds: string[],
  clientProfileId?: string
): Promise<SourceIndexRecord[]> {
  if (ledgerEntryIds.length === 0) return [];
  const idSet = new Set(ledgerEntryIds);
  const settings = await getAllSettings();
  return Object.entries(settings)
    .filter(([key]) =>
      clientProfileId
        ? key.startsWith(SOURCE_PROFILE_INDEX_PREFIX)
        : key.startsWith(SOURCE_INDEX_PREFIX)
    )
    .map(([, value]) => parseJson<SourceIndexRecord>(value))
    .filter((value): value is SourceIndexRecord => Boolean(value))
    .filter((record) => clientProfileId ? record.client_profile_id === clientProfileId : !record.client_profile_id)
    .filter((record) => idSet.has(record.ledger_entry_id));
}

export async function listAllSourceIndexRecordsByLedgerIds(
  ledgerEntryIds: string[]
): Promise<SourceIndexRecord[]> {
  if (ledgerEntryIds.length === 0) return [];
  const idSet = new Set(ledgerEntryIds);
  const settings = await getAllSettings();
  return Object.entries(settings)
    .filter(([key]) => key.startsWith(SOURCE_INDEX_PREFIX) || key.startsWith(SOURCE_PROFILE_INDEX_PREFIX))
    .map(([, value]) => parseJson<SourceIndexRecord>(value))
    .filter((value): value is SourceIndexRecord => Boolean(value))
    .filter((record) => idSet.has(record.ledger_entry_id));
}

export async function getProfileSource(
  clientProfileId: string,
  sourceId: string
): Promise<RegisteredSourceConfig | null> {
  return parseJson<RegisteredSourceConfig>(await getSetting(profileSourceKey(clientProfileId, sourceId), ""));
}

export async function saveProfileSource(config: RegisteredSourceConfig): Promise<void> {
  if (!config.client_profile_id) {
    throw new Error("client_profile_id is required for profile-scoped sources");
  }
  await setSetting(profileSourceKey(config.client_profile_id, config.source_id), JSON.stringify(config));
}

export async function listProfileSources(clientProfileId: string): Promise<RegisteredSourceConfig[]> {
  const settings = await getAllSettings();
  return Object.entries(settings)
    .filter(([key]) => key.startsWith(`${SOURCE_PROFILE_PREFIX}${clientProfileId}:`))
    .map(([, value]) => parseJson<RegisteredSourceConfig>(value))
    .filter((value): value is RegisteredSourceConfig => Boolean(value))
    .sort((a, b) => a.source_id.localeCompare(b.source_id));
}

export async function deleteProfileSource(clientProfileId: string, sourceId: string): Promise<void> {
  await setSetting(profileSourceKey(clientProfileId, sourceId), "");
  await setSetting(profileSourceStatusKey(clientProfileId, sourceId), "");
  const settings = await getAllSettings();
  const prefix = `${SOURCE_PROFILE_INDEX_PREFIX}${clientProfileId}:${sourceId}:`;
  const bridgeRequestPrefix = `${SOURCE_BRIDGE_REQUEST_PREFIX}${clientProfileId}:${sourceId}:`;
  const bridgeResultPrefix = `${SOURCE_BRIDGE_RESULT_PREFIX}${clientProfileId}:${sourceId}:`;
  for (const key of Object.keys(settings)) {
    if (key.startsWith(prefix) || key.startsWith(bridgeRequestPrefix) || key.startsWith(bridgeResultPrefix)) {
      await setSetting(key, "");
    }
  }
}

export async function getProfileSourceStatus(
  clientProfileId: string,
  sourceId: string
): Promise<SourceStatusRecord | null> {
  return parseJson<SourceStatusRecord>(await getSetting(profileSourceStatusKey(clientProfileId, sourceId), ""));
}

export async function resolveSourceConfig(
  sourceId: string,
  clientProfileId?: string
): Promise<SourceConfigLookup> {
  if (clientProfileId) {
    const profileConfig = await getProfileSource(clientProfileId, sourceId);
    if (profileConfig) {
      return { config: profileConfig, scope: "profile" };
    }
  }

  const sharedConfig = await getRegisteredSource(sourceId);
  return sharedConfig
    ? { config: sharedConfig, scope: "shared" }
    : { config: null, scope: null };
}

export async function saveBridgeRequest(record: BridgeRequestRecord): Promise<void> {
  await setSetting(
    bridgeRequestKey(record.request_id, record.client_profile_id, record.source_id),
    JSON.stringify(record)
  );
}

export async function getBridgeRequest(
  requestId: string,
  clientProfileId?: string,
  sourceId?: string
): Promise<BridgeRequestRecord | null> {
  const settings = await getAllSettings();
  for (const [key, value] of Object.entries(settings)) {
    if (!key.startsWith(SOURCE_BRIDGE_REQUEST_PREFIX)) continue;
    if (clientProfileId && !key.includes(`:${clientProfileId}:`)) continue;
    if (sourceId && !key.includes(`:${sourceId}:`)) continue;
    const parsed = parseJson<BridgeRequestRecord>(value);
    if (parsed?.request_id === requestId) {
      return parsed;
    }
  }
  return null;
}

export async function listBridgeRequests(filters?: {
  source_id?: string;
  client_profile_id?: string;
  status?: BridgeRequestRecord["status"];
  limit?: number;
}): Promise<BridgeRequestRecord[]> {
  const settings = await getAllSettings();
  let records = Object.entries(settings)
    .filter(([key]) => key.startsWith(SOURCE_BRIDGE_REQUEST_PREFIX))
    .map(([, value]) => parseJson<BridgeRequestRecord>(value))
    .filter((value): value is BridgeRequestRecord => Boolean(value));

  if (filters?.source_id) {
    records = records.filter((record) => record.source_id === filters.source_id);
  }
  if (filters?.client_profile_id) {
    records = records.filter((record) => record.client_profile_id === filters.client_profile_id);
  }
  if (filters?.status) {
    records = records.filter((record) => record.status === filters.status);
  }

  records.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return filters?.limit ? records.slice(0, filters.limit) : records;
}

export async function claimBridgeRequests(args: {
  source_id?: string;
  client_profile_id?: string;
  limit?: number;
  claimed_by: string;
  ttl_ms?: number;
}): Promise<BridgeRequestRecord[]> {
  const now = new Date();
  const ttlMs = args.ttl_ms || 5 * 60 * 1000;
  const requests = await listBridgeRequests({
    source_id: args.source_id,
    client_profile_id: args.client_profile_id,
  });
  const claimable = requests.filter((request) => {
    if (request.status === "pending") return true;
    if (request.status !== "claimed" || !request.claimed_at) return false;
    return now.getTime() - new Date(request.claimed_at).getTime() > ttlMs;
  }).slice(0, args.limit || 10);

  const claimed: BridgeRequestRecord[] = [];
  for (const request of claimable) {
    const updated: BridgeRequestRecord = {
      ...request,
      status: "claimed",
      claimed_at: now.toISOString(),
      claimed_by: args.claimed_by,
      updated_at: now.toISOString(),
    };
    await saveBridgeRequest(updated);
    claimed.push(updated);
  }

  return claimed;
}

export async function saveBridgeResult(record: BridgeResultRecord): Promise<void> {
  await setSetting(
    bridgeResultKey(record.request_id, record.client_profile_id, record.source_id),
    JSON.stringify(record)
  );
}

export async function getBridgeResult(
  requestId: string,
  clientProfileId?: string,
  sourceId?: string
): Promise<BridgeResultRecord | null> {
  const settings = await getAllSettings();
  for (const [key, value] of Object.entries(settings)) {
    if (!key.startsWith(SOURCE_BRIDGE_RESULT_PREFIX)) continue;
    if (clientProfileId && !key.includes(`:${clientProfileId}:`)) continue;
    if (sourceId && !key.includes(`:${sourceId}:`)) continue;
    const parsed = parseJson<BridgeResultRecord>(value);
    if (parsed?.request_id === requestId) {
      return parsed;
    }
  }
  return null;
}
