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
}

export interface SourceSyncMetadata {
  cursor?: string;
  etag?: string;
  synced_at?: string;
  updated_at?: string;
}

export interface NormalizedSourceDocument {
  source_id: string;
  item_id: string;
  system: string;
  source_type: string;
  title: string;
  body: string;
  locator: string;
  created_at?: string;
  updated_at?: string;
  tags?: string[];
  attachments?: Array<{ name: string; locator: string }>;
  provenance: SourceProvenance;
  sync: SourceSyncMetadata;
}

export interface RegisteredSourceConfig {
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
  disabled?: boolean;
  added_at: string;
  updated_at: string;
  provenance_defaults?: Omit<SourceProvenance, "locator" | "source_type">;
}

export interface SourceAdapter {
  id: string;
  execution_mode: SourceExecutionMode;
  fetch?(config: RegisteredSourceConfig): Promise<NormalizedSourceDocument[]>;
}
