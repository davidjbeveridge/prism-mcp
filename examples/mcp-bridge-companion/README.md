# MCP Bridge Companion Example

This example is a small stdlib-only Python companion for Prism's `mcp_bridge` source kind.

It does three things:

1. claims queued bridge work from Prism with `source_bridge_claim`
2. dispatches each claimed request to a local command wrapper based on `tool_name`
3. submits either raw payload or an error back with `source_bridge_submit`

This is intentionally a local execution boundary, not a direct transport to third-party MCP servers. That keeps it usable with:

- enterprise CLI wrappers
- `gh`
- Claude CLI or other locked-down helper flows
- custom shell or Python shims around internal tools

Read [`docs/mcp-bridge-companion.md`](../../docs/mcp-bridge-companion.md) for the full contract and operational flow.

## Files

- `bridge_companion.py` — the polling companion
- `bridge-tools.example.json` — example configuration

## Command Contract

Each mapped tool wrapper:

- receives the full claimed `BridgeRequestRecord` JSON on stdin
- writes raw bridge payload to stdout
- exits `0` on success
- exits non-zero on failure, with stderr used as the submitted bridge error

If the mapping declares `payload_format: "json"` or `"jsonl"`, the companion validates stdout before submitting it back to Prism. Malformed output is submitted as `error`.

Mappings can also set `timeout_seconds` to stop a stuck wrapper from blocking the polling loop indefinitely.

## Example

```bash
python3 examples/mcp-bridge-companion/bridge_companion.py \
  --config examples/mcp-bridge-companion/bridge-tools.example.json \
  --once
```

## Typical Slack Flow

1. Register [`examples/source-profiles/mcp_bridge/slack-history.json`](../source-profiles/mcp_bridge/slack-history.json) with `source_profile_register`
2. Run `source_sync` for that source
3. Start the companion
4. The companion claims `slack_history_export` requests
5. Your local wrapper runs the real Slack export path
6. The companion submits raw JSON payloads back to Prism
