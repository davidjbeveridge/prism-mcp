# Source Adapters and Ingestion

This document defines the first source-ingestion architecture for Prism.

## Goals

- Support enterprise and local sources through a single adapter model.
- Normalize HTTP API, CLI, and filesystem-backed sources into one canonical document shape.
- Preserve provenance so source-backed knowledge remains auditable and searchable.
- Keep generic core architecture upstream-friendly while allowing private adapters in a fork.

## Adapter Modes

Each source adapter declares one execution mode:

- `http_api`
- `cli_command`
- `filesystem`

Auth and execution are adapter-owned. The core does not impose a centralized auth framework.

## Canonical Source Document

Every ingested source item should normalize into a document with:

- stable source item id
- source system id
- source type
- display title
- normalized text body
- source locator or URI
- created and updated timestamps when available
- provenance metadata
- sync metadata for incremental refresh
- tags or keywords
- attachment or related-file metadata when available

## Provenance Model

Provenance must be explicit and structured. It should be sufficient for:

- Confluence pages
- Google Drive files
- Slack messages and threads
- local transcript files
- generic HTTP API records

At minimum provenance should capture:

- system
- source type
- locator
- authorship/editor metadata when available
- workspace or tenant hint when available
- retrieval mode used to access the data

## Current Runtime

The current implementation keeps source runtime state out of the core ledger schema.
Registrations, sync checkpoints, and source index records all live in config storage so the fork can ship the ingestion runtime without an immediate SQLite/Supabase migration.

The current lifecycle is:

1. register a source definition
2. optionally register a client-scoped source profile
3. inspect registered sources
4. ingest explicit items through `source_ingest`
5. run incremental refresh through `source_sync`
6. inspect stored sync state through `source_status`
7. search source-backed memory through `source_search`

Ingested content is still written into the existing session ledger so it participates in Prism memory. Source-specific provenance and dedupe state are tracked in sidecar records keyed by source item id.

## MCP Client Configuration

The runtime now supports client-scoped source profiles in addition to the shared source registry.

Client-scoped tools:

- `source_profile_register`
- `source_profile_list`
- `source_profile_promote`
- `source_profile_delete`

The ingestion and search tools also accept `client_profile_id` so an MCP client can declaratively provision its own source set without colliding with other clients.

Resolution order is:

1. client-scoped source profile when `client_profile_id` is provided
2. shared source registry entry

Client-scoped status and source index records are namespaced separately from the shared registry.

## Secrets

Client-scoped source profiles may persist raw auth values through `auth_config`.

Current limitation:

- these values are stored in the existing config store
- the current config store is plaintext settings storage
- there is no encrypted-at-rest secret store in this implementation yet

## Proving Adapters

This branch ships two proving adapters:

- `local_files`
- `generic_http`

`local_files` supports transcript-style ingestion from explicit paths or a configured root path with extension filtering and timestamp-based sync.

`generic_http` supports explicit locators or a configured base locator and provides a minimal scaffold for future API-backed adapters.

## Fork Boundary

Keep generic source contracts, normalization, and registration in core.
Keep enterprise-specific adapters private-first unless they are intentionally promoted upstream.
