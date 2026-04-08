# Source Profile Recipes

This guide turns the generic source platform into an operator workflow.

Start with the canonical schema in [`docs/source-adapters.md`](./source-adapters.md), then use the example profiles in [`examples/source-profiles/`](../examples/source-profiles/README.md) as copy-paste templates.

## Registration Workflow

Client-scoped profile:

1. copy the nearest example profile
2. replace `__SET_ME__` placeholders
3. call `source_profile_register` with the full JSON object
4. call `source_preview`
5. call `source_ingest` or `source_sync`

Shared source:

1. start from the same example profile
2. remove `client_profile_id`
3. call `source_register`
4. use `source_list`, `source_preview`, `source_ingest`, and `source_sync` the same way

Use `source_preview` before the first ingest on every new profile. It is the fastest way to catch bad selectors, bad templates, and wrong payload assumptions.

## Example Map

Use these shipped examples as starting points:

- [`examples/source-profiles/filesystem/zoom-transcripts.json`](../examples/source-profiles/filesystem/zoom-transcripts.json)
- [`examples/source-profiles/http/confluence-pages.json`](../examples/source-profiles/http/confluence-pages.json)
- [`examples/source-profiles/http/google-drive-documents.json`](../examples/source-profiles/http/google-drive-documents.json)
- [`examples/source-profiles/http/generic-cms-template.json`](../examples/source-profiles/http/generic-cms-template.json)
- [`examples/source-profiles/cli/github-gh-search.json`](../examples/source-profiles/cli/github-gh-search.json)
- [`examples/source-profiles/mcp_bridge/slack-history.json`](../examples/source-profiles/mcp_bridge/slack-history.json)

## Recipe Notes

### Zoom transcripts

Use the filesystem profile when a tool writes text files to disk, such as Zoom transcript exports or desktop note dumps.

Adjust:

- `root_path`
- `discovery.roots`
- `allowed_extensions`
- `default_project`

If your transcripts are nested in dated folders, keep `incremental_mode: "timestamp_locator"` so Prism can walk forward safely.

### Confluence pages

The Confluence example assumes:

- Cloud REST API
- bearer token auth in `auth_config.token`
- discovery via the pages list endpoint
- fetch via the page detail endpoint

Adjust:

- `base_locator`
- page list or space filters in `discovery.locator_template`
- body path if your API shape differs

The example leaves locators as the API-provided `webui` link. If your tenant returns a relative path, adapt `locator_template` instead.

### Google Drive documents

The Google Drive example is designed for Google Docs exported as plain text.

Adjust:

- the Drive query in `discovery.locator_template`
- requested fields in the files list
- export MIME type in `fetch.locator_template`

If you need Sheets or Slides instead of Docs, duplicate the profile and change the MIME query and export target.

### Generic CMS / Webflow / Dura-style APIs

Start from the generic CMS template when:

- your API lists content items from a REST endpoint
- each item has an id, title, body, and timestamps
- the service uses bearer token auth

Adapt:

- list endpoint
- fetch endpoint
- `array_path`
- `cursor_path`
- `normalize.metadata_paths`

Keep this profile generic. Do not encode product-specific assumptions into Prism itself.

### GitHub via `gh`

Use the CLI recipe when the authoritative integration path is a trusted local command like `gh`.

Adjust:

- the repo or org arguments
- the selected `--json` fields
- `source_type` if you want separate issue and PR profiles

Prefer discovery-only CLI profiles when the command already returns enough text to normalize. Add a `fetch` section only if the initial search response is too shallow.

### Slack via bridge

Use the bridge recipe when Prism should not invoke the system directly.

The shipped Slack profile assumes:

- Prism queues a bridge request
- a local companion claims it
- the companion runs your Slack wrapper
- the wrapper returns raw JSON payload on stdout
- the companion submits that payload with `source_bridge_submit`

Read [`docs/mcp-bridge-companion.md`](./mcp-bridge-companion.md) before deploying the Slack recipe.

## Operator Notes

- `auth_config` is plaintext in this fork. Treat these configs as trusted local operator state.
- Source ingestion never auto-pins memory. Use `knowledge_pin` explicitly when something must be retained durably.
- Use `source_search` after ingest to verify that provenance and locator fields look correct.
