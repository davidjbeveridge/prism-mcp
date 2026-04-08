# Prism MCP Agent Guide

This repository uses repo-local agent instructions and living design docs.

## Read Order

Read these before planning or editing:

1. `CONTRIBUTING.md`
2. `docs/development-workflow.md`
3. `docs/source-adapters.md` when touching source connectors, ingestion, bridge flows, or source-aware search/export
4. `docs/source-profile-recipes.md` when touching operator-facing source examples or registration workflows
5. `docs/mcp-bridge-companion.md` when touching bridge-backed source flows or local companion behavior
6. `docs/durable-memory.md` when touching durable or pinned memory
7. `docs/rfcs/002-source-adapter-core.md` for source-ingestion design history and invariants
8. `docs/rfcs/003-durable-memory.md` for durable-memory design history
9. Existing subsystem docs under `docs/` relevant to the task
10. Existing tests for the touched subsystem under `tests/`

## Branch And Commit Policy

- Work on a topic branch from `bcba`
- Keep changes scoped to one concern per branch when practical
- Use granular commits with descriptive messages
- Do not open upstream pull requests unless explicitly asked

## Development Workflow

- Use Vitest for all new tests
- Follow test-first development in the existing test style
- Run targeted tests for the touched subsystem while iterating
- Run `npm run build` and `npm test` before finishing a change set
- Perform an internal review pass before merge:
  - behavior/regression review
  - invariant review
  - docs update review

## Documentation Policy

- Add or update discoverable docs for any new public behavior or architectural change
- Keep design docs under `docs/` using the existing hierarchy
- Prefer RFC-style docs for new architecture and workflow docs for development practice

## Invariants

- Do not introduce `console.log` in production code; use `debugLog()` where appropriate
- Preserve existing storage parity patterns across SQLite and Supabase when changing shared contracts
- Prefer additive, backwards-compatible tool changes where possible
