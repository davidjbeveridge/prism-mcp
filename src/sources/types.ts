export type SourceExecutionMode = "http_api" | "cli_command" | "filesystem";

export type SourceAuthMode =
  | "none"
  | "token"
  | "oauth"
  | "session"
  | "external_helper"
  | "preauthenticated";

export interface SourceProvenance {
  system: string;
  source_type: string;
  locator: string;
  workspace_id?: string;
  workspace_name?: string;
  author?: string;
  editor?: string;
  retrieval_mode?: SourceExecutionMode;
  metadata?: Record<string, unknown>;
}

export interface SourceSyncMetadata {
  content_hash?: string;
  upstream_updated_at?: string;
  retrieved_at?: string;
  cursor?: string;
  etag?: string;
  synced_at?: string;
  updated_at?: string;
}

export interface SourceCheckpoint {
  cursor?: string;
  last_synced_at?: string;
  last_item_locator?: string;
}

export interface NormalizedSourceDocument {
  source_id: string;
  source_item_id: string;
  source_system: string;
  source_type: string;
  project: string;
  title: string;
  body_text: string;
  locator: string;
  created_at: string;
  updated_at: string;
  retrieved_at: string;
  tags?: string[];
  attachments?: Array<{ name: string; locator: string }>;
  provenance: SourceProvenance;
  sync_metadata: SourceSyncMetadata;
}

export interface RegisteredSourceConfig {
  client_profile_id?: string;
  source_id: string;
  connector_name: string;
  execution_mode: SourceExecutionMode;
  auth_mode: SourceAuthMode;
  description?: string;
  base_locator?: string;
  command?: string;
  root_path?: string;
  default_project?: string;
  notes?: string;
  tags?: string[];
  file_extensions?: string[];
  auth_config?: Record<string, string>;
  disabled?: boolean;
  added_at: string;
  updated_at: string;
  provenance_defaults?: Omit<SourceProvenance, "locator" | "source_type">;
}

export interface SourceDiscoveredItem {
  item_id: string;
  locator: string;
  updated_at?: string;
  metadata?: Record<string, unknown>;
}

export interface SourceFetchedItem {
  title?: string;
  body_text: string;
  source_type?: string;
  created_at?: string;
  updated_at?: string;
  tags?: string[];
  provenance?: Partial<SourceProvenance>;
  sync_metadata?: Partial<SourceSyncMetadata>;
}

export interface SourceDiscoveryRequest {
  mode: "ingest" | "sync";
  checkpoint?: SourceCheckpoint;
  paths?: string[];
  locators?: string[];
  item_ids?: string[];
  limit?: number;
}

export interface SourceIndexRecord {
  client_profile_id?: string;
  source_id: string;
  source_item_id: string;
  source_system: string;
  source_type: string;
  project: string;
  title: string;
  locator: string;
  ledger_entry_id: string;
  content_hash: string;
  retrieved_at: string;
  updated_at: string;
  provenance: SourceProvenance;
  sync_metadata: SourceSyncMetadata;
}

export interface SourceStatusRecord {
  client_profile_id?: string;
  source_id: string;
  updated_at: string;
  checkpoint?: SourceCheckpoint;
  last_ingest_at?: string;
  last_sync_at?: string;
  last_failure_at?: string;
  last_error?: string | null;
  last_result?: {
    discovered: number;
    fetched: number;
    ingested: number;
    skipped: number;
    dry_run: boolean;
  };
}

export interface SourceIngestResult {
  client_profile_id?: string;
  source_id: string;
  project: string;
  dry_run: boolean;
  discovered: number;
  fetched: number;
  ingested: number;
  skipped: number;
  checkpoint?: SourceCheckpoint;
  entries: Array<{
    source_item_id: string;
    title: string;
    locator: string;
    ledger_entry_id?: string;
    action: "ingested" | "skipped";
  }>;
}

export interface SourceConfigLookup {
  config: RegisteredSourceConfig | null;
  scope: "profile" | "shared" | null;
}

export interface SourceAdapter {
  id: string;
  execution_mode: SourceExecutionMode;
  discover(config: RegisteredSourceConfig, request: SourceDiscoveryRequest): Promise<SourceDiscoveredItem[]>;
  fetch(config: RegisteredSourceConfig, item: SourceDiscoveredItem): Promise<SourceFetchedItem>;
  normalize(
    config: RegisteredSourceConfig,
    item: SourceDiscoveredItem,
    fetched: SourceFetchedItem,
    projectOverride?: string
  ): Promise<NormalizedSourceDocument>;
  buildCheckpoint?(
    items: SourceDiscoveredItem[],
    previous?: SourceCheckpoint
  ): SourceCheckpoint | undefined;
}
