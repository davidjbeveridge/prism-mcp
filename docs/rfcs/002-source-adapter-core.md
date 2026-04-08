# RFC 002: Source Adapter Core

## Historical Note

This RFC captures the original direction for source ingestion. The shipped implementation in this fork moved to a generic declarative source platform plus operator recipes instead of adding provider-specific adapters directly to Prism.

Current operator-facing references:

- `docs/source-adapters.md`
- `docs/source-profile-recipes.md`
- `docs/mcp-bridge-companion.md`
- `examples/source-profiles/README.md`

## Summary

Prism needs a generic source ingestion architecture that supports enterprise APIs, CLI-backed sources, and filesystem-backed documents without hard-coding provider logic into Web Scholar or one-off import paths.

## Goals

- Support `http_api`, `cli_command`, and `filesystem` source modes
- Separate discovery, fetch, normalization, and ingest stages
- Persist source registration without requiring immediate storage migrations
- Normalize source-backed records into a shared document model with provenance
- Keep enterprise-specific adapters separable from upstream-friendly core code

## Core Model

The source core should define:

- `SourceAdapter`
- source registration/config model
- normalized document model
- provenance and sync metadata
- lightweight registry and orchestration helpers

Normalized documents should capture:

- stable source item id
- source system and source type
- title
- normalized text content
- locator URI/path
- created and updated timestamps
- author/source metadata where available
- sync cursor metadata
- tags/keywords

## Near-Term Delivery

The first implementation slice should:

- add source adapter types and registry helpers
- add source registration and listing tools
- persist source registrations in config storage
- avoid coupling the initial registration flow to DB migrations

## Follow-On Work

- ingest and sync tools
- provider recipes for Confluence, Google Drive, Slack, `gh`, and local files
- generic HTTP adapter helpers
- provenance-aware search and export integration
