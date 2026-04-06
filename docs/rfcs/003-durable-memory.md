# RFC 003: Durable Memory

## Summary

Prism currently uses `importance` for reinforcement and graduation. Durable memory should be a separate concept that guarantees retention and inclusion without overloading importance semantics.

## Goals

- Keep `importance` for emergent ranking and behavioral reinforcement
- Add explicit pinned or durable memory state
- Guarantee durable memory survives pruning and compaction paths unless explicitly removed
- Blend durable memory into context and search flows as a distinct retrieval channel

## Design Direction

Durable memory should be modeled separately from importance.

Expected characteristics:

- explicitly pinned by id
- scoped by project
- reversible without mutating importance
- exported and re-importable
- visible in `session_load_context`
- blended into search results without pretending it is a normal similarity hit

## Near-Term Delivery

The first implementation slice should:

- add a durable-memory registry
- add tools to pin, unpin, and list durable memories
- blend durable entries into context and search responses
- persist durable state without immediate ledger table migrations

## Follow-On Work

- schema-level durable persistence for direct DB querying
- stronger pruning/compaction guarantees in backend routines
- source-backed durable promotion flows
