# Generic Source Platform

This document describes the current generic source platform in Prism. The goal is to let MCP clients wire real data sources into Prism memory without adding provider-specific adapters to Prism itself.

See also:

- [`docs/source-profile-recipes.md`](./source-profile-recipes.md) for operator recipes
- [`docs/mcp-bridge-companion.md`](./mcp-bridge-companion.md) for the bridge companion flow
- [`examples/source-profiles/README.md`](../examples/source-profiles/README.md) for copy-paste example profiles

## Goals

- Support local, API-backed, CLI-backed, and bridged sources through one declarative profile model.
- Keep ingestion, indexing, provenance, sync state, search, and export inside Prism.
- Let MCP clients define provider integrations through client-scoped source profiles.
- Keep durable memory explicit and manual. Source ingestion never auto-pins records.

## Source Kinds

Prism supports four generic source kinds:

- `filesystem`
- `http`
- `cli`
- `mcp_bridge`

Execution behavior:

- `filesystem`, `http`, and `cli` execute inside Prism.
- `mcp_bridge` uses a cooperative polling bridge. Prism queues work, a client-side companion claims it, executes external MCP tools, and submits the results back for normalization and ingestion.

## Declarative Source Profiles

Both shared source registrations and client-scoped source profiles use the same declarative config shape.

Core fields:

- `source_id`
- `client_profile_id` for client-scoped profiles
- `connector_name`
- `source_kind`
- `execution_mode`
- `incremental_mode`
- `auth_mode`
- `default_project`
- `enabled`
- `tags`
- `auth_config`
- `provenance_defaults`
- `discovery`
- `fetch`
- `normalize`
- `limits`
- `timeouts`
- `retry`
- `static_metadata`

Resolution order:

1. client-scoped source profile when `client_profile_id` is provided
2. shared source registration

Promotion is supported from client profile to shared source registration.

## Discovery, Fetch, and Normalize

Profiles use three declarative sections:

- `discovery`
- `fetch`
- `normalize`

Supported payload formats:

- `text`
- `json`
- `jsonl`

Supported template placeholders:

- `{{item.field}}`
- `{{fetch.field}}`
- `{{checkpoint.cursor}}`
- `{{source.field}}`

Templates are intentionally simple:

- Mustache-style placeholders only
- no expressions
- no loops
- no arbitrary code execution

Selectors use dotted paths into parsed payload objects.

### Discovery

By source kind:

- `filesystem`: `roots`, `paths`, `globs`, `allowed_extensions`
- `http`: request method, headers, body template, `array_path`, optional `cursor_path`
- `cli`: command, args, env, cwd, payload format, `array_path`, optional `cursor_path`
- `mcp_bridge`: tool name, arguments template, payload format, `array_path`, optional `cursor_path`

### Fetch

Fetch is optional for every source kind.

- If omitted, discovery output is treated as the full item payload.
- If present, fetch templates can interpolate discovered item data.

### Normalize

Normalization maps raw discovery and fetch payloads into the canonical Prism source document:

- `source_item_id_path` or `source_item_id_template`
- `locator_path` or `locator_template`
- `title_path` or `title_template`
- `body_path` or `body_template`
- `created_at_path`
- `updated_at_path`
- `author_path`
- `editor_path`
- `tags_path`
- `metadata_paths`
- `source_type`

The normalized target is always full text plus structured provenance, not summaries.

## Canonical Source Document

Every ingested record is normalized into a single shape:

- `source_id`
- `source_item_id`
- `source_system`
- `source_type`
- `project`
- `title`
- `body_text`
- `locator`
- `created_at`
- `updated_at`
- `retrieved_at`
- `tags`
- `provenance`
- `sync_metadata`

Provenance is structured and queryable. It includes:

- system
- source type
- locator
- workspace id or name when available
- author and editor when available
- retrieval mode
- adapter-specific metadata

## Incremental Sync Modes

Supported sync modes:

- `full_scan_dedup`
- `timestamp_locator`
- `cursor_token`
- `none`

Checkpoint behavior:

- `timestamp_locator` uses `last_synced_at` plus `last_item_locator` as a stable tie-breaker
- `cursor_token` preserves an opaque cursor alongside any timestamp fields
- `full_scan_dedup` performs full scans while deduplicating by source item id plus content hash
- `none` disables checkpoint advancement

Operational guarantees:

- `dry_run` never persists checkpoints or success timestamps
- failed runs preserve the previous checkpoint
- failures record `last_error` and `last_failure_at`
- successful runs clear `last_error`

## Bridge Flow

`mcp_bridge` is the generic escape hatch for systems Prism should not invoke directly.

Flow:

1. Prism creates a pending bridge request.
2. A client-side companion claims pending work.
3. The companion runs the configured external MCP tool.
4. The companion submits the raw result payload back to Prism.
5. Prism normalizes and ingests the result using the source profile.

Bridge records are stored in config storage and are not exported with memory payloads.

Bridge companion contract:

- if the bridge tool already returns fully materialized records, the companion may submit raw `payload`
- if the bridge tool returns discovery stubs or multi-step results, the companion should submit explicit normalized `documents`
- `source_preview` with raw payload interprets that payload as the current bridge operation output

## MCP Tool Surface

Shared source tools:

- `source_register`
- `source_list`

Client profile tools:

- `source_profile_register`
- `source_profile_list`
- `source_profile_promote`
- `source_profile_delete`

Runtime tools:

- `source_ingest`
- `source_sync`
- `source_status`
- `source_search`
- `source_preview`

Bridge tools:

- `source_bridge_claim`
- `source_bridge_submit`

`source_preview` runs discovery and normalization without writing memory. It is the primary debugging surface for client-authored source profiles.

For ready-to-adapt example profiles, start in [`examples/source-profiles/`](../examples/source-profiles/README.md).

## Search and Export

Source-backed records are written into the session ledger and indexed in sidecar source records. Search can filter by:

- `source_id`
- `source_kind`
- `client_profile_id`
- `source_system`
- provenance fields such as author, editor, and workspace id

Exports preserve:

- ledger entries
- source envelopes and provenance
- sync metadata
- durable pin state

Exports omit:

- shared source configs
- client profile configs
- source checkpoints
- bridge queues and bridge results

## Secrets

`auth_config` values are persisted in the existing config store.

Current limitation:

- this is plaintext storage
- there is no encrypted-at-rest secret manager in this fork

Treat CLI and bridge integrations as trusted local automation.

## Fork Boundary

Prism owns:

- declarative profile parsing
- execution for generic source kinds
- normalization
- ingestion
- provenance
- sync state
- bridge queueing
- source-aware search
- export behavior

Prism does not own provider-specific adapters in this program. Real providers should be wired from MCP client configuration using the generic source kinds.
