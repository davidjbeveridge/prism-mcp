export type SourceExecutionMode = "http_api" | "cli_command" | "filesystem";
export type SourceKind = "filesystem" | "http" | "cli" | "mcp_bridge";
export type IncrementalMode = "full_scan_dedup" | "timestamp_locator" | "cursor_token" | "none";
export type SourcePayloadFormat = "text" | "json" | "jsonl";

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

export interface SourceDiscoveryConfig {
  roots?: string[];
  paths?: string[];
  globs?: string[];
  allowed_extensions?: string[];
  recursive?: boolean;
  locator_template?: string;
  method?: string;
  headers?: Record<string, string>;
  body_template?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  tool_name?: string;
  arguments?: Record<string, string>;
  payload_format?: SourcePayloadFormat;
  array_path?: string;
  cursor_path?: string;
}

export interface SourceFetchConfig {
  locator_template?: string;
  method?: string;
  headers?: Record<string, string>;
  body_template?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  tool_name?: string;
  arguments?: Record<string, string>;
  payload_format?: SourcePayloadFormat;
  array_path?: string;
  cursor_path?: string;
}

export interface SourceNormalizeConfig {
  source_item_id_path?: string;
  source_item_id_template?: string;
  locator_path?: string;
  locator_template?: string;
  title_path?: string;
  title_template?: string;
  body_path?: string;
  body_template?: string;
  created_at_path?: string;
  updated_at_path?: string;
  author_path?: string;
  editor_path?: string;
  tags_path?: string;
  metadata_paths?: Record<string, string>;
  source_type?: string;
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
  source_kind?: SourceKind;
  incremental_mode?: IncrementalMode;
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
  enabled?: boolean;
  disabled?: boolean;
  discovery?: SourceDiscoveryConfig;
  fetch?: SourceFetchConfig;
  normalize?: SourceNormalizeConfig;
  limits?: {
    max_items?: number;
  };
  timeouts?: {
    request_ms?: number;
    command_ms?: number;
    bridge_claim_ttl_ms?: number;
  };
  retry?: {
    max_attempts?: number;
  };
  static_metadata?: Record<string, string>;
  added_at: string;
  updated_at: string;
  provenance_defaults?: Omit<SourceProvenance, "locator" | "source_type">;
}

export interface SourceDiscoveredItem {
  item_id: string;
  locator: string;
  updated_at?: string;
  raw_item?: unknown;
  metadata?: Record<string, unknown>;
}

export interface SourceFetchedItem {
  title?: string;
  body_text?: string;
  source_type?: string;
  created_at?: string;
  updated_at?: string;
  tags?: string[];
  raw_payload?: unknown;
  payload_format?: SourcePayloadFormat;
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
  source_kind: SourceKind;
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
  source_kind?: SourceKind;
  updated_at: string;
  checkpoint?: SourceCheckpoint;
  last_ingest_at?: string;
  last_sync_at?: string;
  last_failure_at?: string;
  last_error?: string | null;
  pending_bridge_requests?: number;
  last_preview_at?: string;
  last_result?: {
    discovered: number;
    fetched: number;
    ingested: number;
    skipped: number;
    dry_run: boolean;
    queued?: number;
  };
}

export interface SourceIngestResult {
  client_profile_id?: string;
  source_id: string;
  project: string;
  source_kind?: SourceKind;
  dry_run: boolean;
  discovered: number;
  fetched: number;
  ingested: number;
  skipped: number;
  queued?: number;
  checkpoint?: SourceCheckpoint;
  bridge_requests?: string[];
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

export interface SourcePreviewResult {
  source_id: string;
  client_profile_id?: string;
  source_kind: SourceKind;
  discovered: SourceDiscoveredItem[];
  normalized: NormalizedSourceDocument[];
  mapping_errors: string[];
  bridge_request?: BridgeRequestRecord;
}

export type BridgeRequestStatus = "pending" | "claimed" | "completed" | "failed";

export interface BridgeRequestRecord {
  request_id: string;
  source_id: string;
  client_profile_id?: string;
  source_kind: "mcp_bridge";
  project: string;
  mode: "ingest" | "sync" | "preview";
  status: BridgeRequestStatus;
  created_at: string;
  updated_at: string;
  claimed_at?: string;
  claimed_by?: string;
  completed_at?: string;
  error?: string | null;
  checkpoint?: SourceCheckpoint;
  request: {
    tool_name: string;
    arguments: Record<string, string>;
    payload_format: SourcePayloadFormat;
    array_path?: string;
    operation: "discovery" | "fetch" | "direct";
  };
}

export interface BridgeResultRecord {
  request_id: string;
  source_id: string;
  client_profile_id?: string;
  created_at: string;
  updated_at: string;
  status: "submitted" | "ingested" | "failed";
  payload_format?: SourcePayloadFormat;
  payload_hash?: string;
  ingested?: number;
  skipped?: number;
  error?: string | null;
}

export interface SourceAdapter {
  id: string;
  source_kind: SourceKind;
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
    config: RegisteredSourceConfig,
    items: SourceDiscoveredItem[],
    previous?: SourceCheckpoint
  ): SourceCheckpoint | undefined;
}
