# Development Workflow

This fork follows a strict branch-based, test-first workflow built on the existing Prism toolchain.

## Branching

- Base all work on `bcba`
- Create a topic branch for each coherent change set
- Keep branch scope narrow enough to review and revert cleanly

Recommended branch naming:

- `feature/source-adapters-core`
- `feature/durable-memory`
- `feature/agent-harness`
- `feature/generic-source-platform`

## Commit Discipline

- Make granular commits with descriptive messages
- Keep each commit scoped to one behavior or one documentation unit
- Commit tests with the implementation they validate

## Test-First Policy

Use the repository's existing Vitest framework.

Standard loop:

1. Add or update focused tests for the intended behavior
2. Implement the smallest change that satisfies those tests
3. Run targeted suites during iteration
4. Run full verification before merge

Core commands:

```bash
npm run build
npm test
```

Helpful targeted commands:

```bash
npx vitest run tests/<target>.test.ts
npm run test:watch
```

## Required Review Gates

Every meaningful change set must pass:

1. Targeted subsystem tests
2. `npm run build`
3. `npm test`
4. Internal code review pass
5. Documentation review pass for any public or architectural change

## Internal Review Checklist

- Behavior matches the tests and user-facing contract
- Existing flows remain backward compatible unless intentionally changed
- Shared abstractions stay SQLite/Supabase-safe
- New tools are wired through definitions, exports, server registration, and tests
- Docs are placed in the existing hierarchy and linked from `AGENTS.md` when needed

## Documentation Rules

- Architecture changes go in `docs/rfcs/`
- Workflow rules go in `docs/`
- Runtime and operator-facing subsystem docs stay in `docs/` and must be linked from `AGENTS.md`
- Keep README changes focused on settled user-facing behavior, not in-flight design work
