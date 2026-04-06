---
description: Development workflow for repo changes
---

# Prism Development Workflow

Before implementing:

1. Read `AGENTS.md`
2. Read `CONTRIBUTING.md`
3. Read the relevant docs in `docs/`
4. Review the existing tests in the touched subsystem

During implementation:

- Work on a topic branch from `bcba`
- Add tests first in the existing Vitest style
- Keep commits granular and descriptive
- Update discoverable docs when architecture or public behavior changes

Before finishing:

- Run targeted tests
- Run `npm run build`
- Run `npm test`
- Perform an internal review pass for regressions and invariants
