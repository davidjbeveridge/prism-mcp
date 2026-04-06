---
description: Branch-first, test-first workflow for Prism development
alwaysApply: true
---

# Development Workflow

Before making code changes:

1. Read `AGENTS.md`
2. Read `CONTRIBUTING.md`
3. Read `tests/README.md`
4. Read the relevant design doc in `docs/`

## Rules

- Use a topic branch from `bcba`
- Keep commits small and descriptive
- Write or update Vitest coverage first
- Run targeted tests, then `npm run build`, then `npm test`
- Update docs for any new public behavior or architecture
- Do not open upstream PRs unless explicitly told to
