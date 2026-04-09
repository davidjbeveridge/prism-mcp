#!/usr/bin/env python3
"""
Prism MCP Bridge Companion
==========================

Small stdlib-only polling companion for Prism `mcp_bridge` sources.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any


def extract_text_content(result: dict[str, Any]) -> str:
    parts = result.get("content", [])
    texts: list[str] = []
    for part in parts:
        if part.get("type") == "text":
            texts.append(part.get("text", ""))
    return "\n".join(texts).strip()


def extract_json_tail(text: str) -> Any:
    stripped = text.strip()
    if not stripped:
        return None
    for separator in ("\n\n", "\r\n\r\n"):
        if separator in stripped:
            candidate = stripped.rsplit(separator, 1)[-1].strip()
            if candidate.startswith("{") or candidate.startswith("["):
                return json.loads(candidate)
    if stripped.startswith("{") or stripped.startswith("["):
        return json.loads(stripped)
    raise ValueError(f"Could not extract JSON payload from tool response: {stripped}")


class PrismToolClient:
    def __init__(self, command: str, args: list[str], env: dict[str, str] | None = None):
        self.command = command
        self.args = args
        self.env = {**os.environ, **(env or {})}
        self.process: subprocess.Popen[bytes] | None = None
        self.request_id = 0

    def connect(self) -> None:
        self.process = subprocess.Popen(
            [self.command] + self.args,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=self.env,
            bufsize=0,
        )
        self._send_request("initialize", {
            "protocolVersion": "2024-11-05",
            "capabilities": {
                "roots": {
                    "listChanged": True
                }
            },
            "clientInfo": {
                "name": "prism-mcp-bridge-companion",
                "version": "1.0.0"
            }
        })
        self._send_notification("notifications/initialized", {})

    def close(self) -> None:
        if not self.process:
            return
        try:
            assert self.process.stdin is not None
            self.process.stdin.close()
            self.process.wait(timeout=5)
        except Exception:
            self.process.kill()
        finally:
            self.process = None

    def call_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        response = self._send_request("tools/call", {
            "name": name,
            "arguments": arguments,
        })
        result = response.get("result", {})
        return {
            "content": result.get("content", []),
            "isError": bool(result.get("isError", False)),
        }

    def _send_request(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        if not self.process or not self.process.stdin or not self.process.stdout:
            raise RuntimeError("Prism tool client is not connected")
        self.request_id += 1
        request = {
            "jsonrpc": "2.0",
            "id": self.request_id,
            "method": method,
            "params": params,
        }
        self.process.stdin.write((json.dumps(request) + "\n").encode("utf-8"))
        self.process.stdin.flush()

        while True:
            line = self.process.stdout.readline()
            if not line:
                raise RuntimeError("Prism MCP process closed stdout unexpectedly")
            text = line.decode("utf-8").strip()
            if not text:
                continue
            try:
                message = json.loads(text)
            except json.JSONDecodeError:
                continue
            if message.get("id") == self.request_id:
                if "error" in message:
                    raise RuntimeError(message["error"].get("message", "Unknown JSON-RPC error"))
                return message

    def _send_notification(self, method: str, params: dict[str, Any]) -> None:
        if not self.process or not self.process.stdin:
            raise RuntimeError("Prism tool client is not connected")
        notification = {
            "jsonrpc": "2.0",
            "method": method,
            "params": params,
        }
        self.process.stdin.write((json.dumps(notification) + "\n").encode("utf-8"))
        self.process.stdin.flush()


def load_config(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def build_tool_map(config: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {
        entry["tool_name"]: entry
        for entry in config.get("tools", [])
    }


def claim_requests(
    client: PrismToolClient,
    claimed_by: str,
    limit: int,
    source_id: str | None = None,
    client_profile_id: str | None = None,
) -> list[dict[str, Any]]:
    args: dict[str, Any] = {
        "claimed_by": claimed_by,
        "limit": limit,
    }
    if source_id:
        args["source_id"] = source_id
    if client_profile_id:
        args["client_profile_id"] = client_profile_id

    result = client.call_tool("source_bridge_claim", args)
    if result.get("isError"):
        raise RuntimeError(extract_text_content(result))
    text = extract_text_content(result)
    if "no pending bridge requests" in text.lower():
        return []
    try:
        payload = extract_json_tail(text)
    except ValueError as exc:
        raise RuntimeError(f"Unable to parse bridge claim response: {exc}") from exc
    if not isinstance(payload, list):
        raise RuntimeError(f"Expected bridge claim payload to be a list, got: {type(payload).__name__}")
    return payload


def submit_result(
    client: PrismToolClient,
    request_id: str,
    payload: str | None = None,
    payload_format: str | None = None,
    error: str | None = None,
) -> None:
    args: dict[str, Any] = {"request_id": request_id}
    if error is not None:
        args["error"] = error
    else:
        args["payload"] = payload or ""
        if payload_format:
            args["payload_format"] = payload_format
    result = client.call_tool("source_bridge_submit", args)
    if result.get("isError"):
        raise RuntimeError(extract_text_content(result))


def validate_payload(payload: str, payload_format: str) -> None:
    if payload_format == "json":
        json.loads(payload)
        return
    if payload_format == "jsonl":
        for line in payload.splitlines():
            line = line.strip()
            if line:
                json.loads(line)


def run_mapping(mapping: dict[str, Any], request: dict[str, Any]) -> tuple[str | None, str | None]:
    command = mapping.get("command")
    if not isinstance(command, list) or not command:
        return None, f"Invalid command mapping for tool {mapping.get('tool_name')}"
    env = {
        **os.environ,
        **{str(key): str(value) for key, value in mapping.get("env", {}).items()},
    }
    timeout_seconds = mapping.get("timeout_seconds")
    timeout = float(timeout_seconds) if timeout_seconds is not None else None
    try:
        completed = subprocess.run(
            [str(part) for part in command],
            input=json.dumps(request),
            text=True,
            capture_output=True,
            env=env,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        timeout_label = int(timeout) if timeout is not None and timeout.is_integer() else timeout
        return None, f"Command timed out after {timeout_label} second(s)"
    if completed.returncode != 0:
        stderr = completed.stderr.strip() or f"Command exited with status {completed.returncode}"
        return None, stderr
    payload = completed.stdout
    payload_format = str(mapping.get("payload_format", "text"))
    try:
        validate_payload(payload, payload_format)
    except Exception as exc:
        return None, f"Malformed {payload_format} payload: {exc}"
    return payload, None


def process_once(
    client: PrismToolClient,
    config: dict[str, Any],
    source_id: str | None = None,
    client_profile_id: str | None = None,
) -> int:
    claimed_by = str(config.get("claimed_by", "bridge-companion"))
    limit = int(config.get("claim_limit", 5))
    requests = claim_requests(client, claimed_by, limit, source_id, client_profile_id)
    if not requests:
        return 0

    tool_map = build_tool_map(config)
    for request in requests:
        request_id = str(request["request_id"])
        tool_name = str(request.get("request", {}).get("tool_name", ""))
        mapping = tool_map.get(tool_name)
        if not mapping:
            submit_result(client, request_id, error=f"No local command mapping configured for bridge tool {tool_name}")
            continue
        payload, error = run_mapping(mapping, request)
        if error:
            submit_result(client, request_id, error=error)
            continue
        submit_result(client, request_id, payload=payload, payload_format=str(mapping.get("payload_format", "text")))
    return len(requests)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Poll Prism mcp_bridge work and dispatch it to local commands.")
    parser.add_argument("--config", required=True, help="Path to the bridge companion JSON config.")
    parser.add_argument("--source-id", help="Optional source_id filter.")
    parser.add_argument("--client-profile-id", help="Optional client_profile_id filter.")
    parser.add_argument("--once", action="store_true", help="Claim and process one batch, then exit.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    config = load_config(Path(args.config))
    prism = config.get("prism", {})
    client = PrismToolClient(
        command=str(prism.get("command", "node")),
        args=[str(part) for part in prism.get("args", ["dist/server.js"])],
        env={str(key): str(value) for key, value in prism.get("env", {}).items()},
    )
    try:
        client.connect()
        try:
            if args.once:
                count = process_once(client, config, args.source_id, args.client_profile_id)
                print(f"processed {count} bridge request(s)")
                return 0

            interval = float(config.get("poll_interval_seconds", 10))
            while True:
                count = process_once(client, config, args.source_id, args.client_profile_id)
                print(f"processed {count} bridge request(s)")
                time.sleep(interval)
        finally:
            client.close()
    except Exception as exc:
        print(f"bridge companion error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
