# MCP Bridge Companion

Prism's `mcp_bridge` source kind is for systems that Prism should not call directly. Instead of hard-coding provider adapters into Prism, a local companion claims bridge work, runs an external wrapper, and submits raw payloads back.

Reference implementation:

- [`examples/mcp-bridge-companion/bridge_companion.py`](../examples/mcp-bridge-companion/bridge_companion.py)
- [`examples/mcp-bridge-companion/bridge-tools.example.json`](../examples/mcp-bridge-companion/bridge-tools.example.json)

## Flow

1. register an `mcp_bridge` source profile
2. run `source_sync` or `source_ingest`
3. Prism queues a pending bridge request
4. the companion calls `source_bridge_claim`
5. the companion dispatches the request by `tool_name`
6. the local wrapper writes raw payload to stdout
7. the companion calls `source_bridge_submit`
8. Prism normalizes and ingests the result

## Bridge Request Shape

The companion receives the full claimed `BridgeRequestRecord`, not only the nested tool arguments.

Important fields:

- `request_id`
- `source_id`
- `client_profile_id`
- `project`
- `mode`
- `checkpoint`
- `request.tool_name`
- `request.arguments`
- `request.payload_format`
- `request.operation`

The reference companion passes the full record on stdin to the mapped local command.

## Local Command Contract

Every mapped command:

- reads one JSON request from stdin
- writes raw bridge payload to stdout
- exits `0` on success
- exits non-zero on failure
- can set `timeout_seconds` in the companion config to fail fast instead of hanging indefinitely

The companion behavior is:

- success: submit `payload` and `payload_format`
- non-zero exit: submit `error`
- malformed `json` or `jsonl` stdout: submit `error`
- unknown `tool_name`: submit `error`

This keeps the bridge usable with:

- Slack wrappers
- `gh`-backed helpers
- Claude CLI flows
- internal SSO-protected shims

## Running The Reference Companion

One batch:

```bash
python3 examples/mcp-bridge-companion/bridge_companion.py \
  --config examples/mcp-bridge-companion/bridge-tools.example.json \
  --once
```

Continuous polling:

```bash
python3 examples/mcp-bridge-companion/bridge_companion.py \
  --config /path/to/bridge-tools.json
```

Optional filters:

- `--source-id`
- `--client-profile-id`

## Slack Recipe

Use [`examples/source-profiles/mcp_bridge/slack-history.json`](../examples/source-profiles/mcp_bridge/slack-history.json) with a tool mapping like:

- `tool_name`: `slack_history_export`
- `command`: wrapper that can reach Slack through your approved path
- `payload_format`: `json`

The wrapper should emit the raw Slack history payload expected by the profile:

- top-level `messages`
- optional `response_metadata.next_cursor`

Prism does the normalization and checkpointing after the companion submits the payload.

## Operational Notes

- This fork persists source profile `auth_config` in plaintext.
- The bridge companion is intentionally small and local-first.
- If a wrapper can already emit fully normalized documents, treat that as an advanced mode. The reference companion only submits raw payloads.
