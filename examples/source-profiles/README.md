# Source Profile Examples

These files are copy-paste starting points for Prism's generic source platform.

Each JSON file is shaped to work as a `source_profile_register` payload:

1. Copy the closest example.
2. Replace `__SET_ME__` placeholders.
3. Run `source_preview` first.
4. Run `source_ingest` for a one-shot import or `source_sync` for checkpointed refresh.

To register a shared source instead of a client-scoped profile:

- remove `client_profile_id`
- send the same payload to `source_register`

Read these first:

- [`docs/source-adapters.md`](../../docs/source-adapters.md) for the canonical schema and runtime behavior
- [`docs/source-profile-recipes.md`](../../docs/source-profile-recipes.md) for provider adaptation guidance
- [`docs/mcp-bridge-companion.md`](../../docs/mcp-bridge-companion.md) for bridge-backed sources

Included examples:

- `filesystem/zoom-transcripts.json`
- `http/confluence-pages.json`
- `http/google-drive-documents.json`
- `http/generic-cms-template.json`
- `cli/github-gh-search.json`
- `mcp_bridge/slack-history.json`

Recommended starting points:

- Local files or transcript archives: `filesystem/zoom-transcripts.json`
- REST APIs with bearer tokens: `http/generic-cms-template.json`
- Confluence Cloud pages: `http/confluence-pages.json`
- Google Docs exported as text: `http/google-drive-documents.json`
- Trusted local CLIs like `gh`: `cli/github-gh-search.json`
- Locked-down SaaS integrations: `mcp_bridge/slack-history.json`
