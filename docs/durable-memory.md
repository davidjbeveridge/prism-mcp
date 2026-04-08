# Durable Memory

Prism already has importance-based reinforcement. Durable memory is a separate concept.

## Why Durable Memory Exists

Importance is emergent and ranking-oriented.
Durable memory is explicit and retention-oriented.

Use durable memory when knowledge must not be forgotten even if it is old, rarely accessed, or semantically weak in a given query.

## First Implementation

The first implementation uses a pinned-memory model:

- durable memories are explicitly pinned by id
- pin state is stored separately from importance
- pin state does not replace existing importance scoring
- source-ingested records are never auto-pinned
- source configs and sync flows do not imply durable retention

## Retrieval Behavior

Pinned memories should:

- survive retention and compaction policies unless explicitly unpinned or deleted
- appear in project context loading
- be blended into project-scoped search results as a separate durable block

Pinned memory is additive. It does not override semantic ranking of normal memories.

## Separation from Importance

Importance remains responsible for:

- behavioral graduation
- warning surfacing
- reinforcement and decay
- rule sync thresholds

Durable state is responsible for:

- explicit retention guarantees
- guaranteed inclusion paths
- operator or agent intent

## Future Direction

Future schema-backed work can move durable state out of config storage into shared backend persistence once the contract stabilizes.

## Export Behavior

Memory export and vault export preserve durable pin state as part of exported records.

- exported ledger entries include a `durable` flag
- export payloads include the project-level durable index
- source profile configs, checkpoints, and bridge work queues are not exported
