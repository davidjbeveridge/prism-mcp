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

## Registration and Sync

The first implementation stores source registrations in config storage so the fork can ship core abstractions without immediate SQLite/Supabase schema changes.

The expected lifecycle is:

1. register a source definition
2. inspect registered sources
3. fetch and normalize source items
4. ingest them into Prism memory
5. later extend to incremental sync

## Fork Boundary

Keep generic source contracts, normalization, and registration in core.
Keep enterprise-specific adapters private-first unless they are intentionally promoted upstream.
