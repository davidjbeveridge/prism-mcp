#!/usr/bin/env python3

from __future__ import annotations

import json
import os
import sys
from pathlib import Path


CLAIM_PATH = Path(os.environ["FAKE_PRISM_CLAIM_PATH"])
SUBMIT_PATH = Path(os.environ["FAKE_PRISM_SUBMIT_PATH"])
claimed_once = False


def load_claims() -> list[dict]:
    with CLAIM_PATH.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def append_submit(arguments: dict) -> None:
    SUBMIT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with SUBMIT_PATH.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(arguments) + "\n")


def send(message: dict) -> None:
    sys.stdout.write(json.dumps(message) + "\n")
    sys.stdout.flush()


for raw_line in sys.stdin:
    raw_line = raw_line.strip()
    if not raw_line:
        continue
    request = json.loads(raw_line)
    if request.get("method") == "initialize":
        send({
            "jsonrpc": "2.0",
            "id": request["id"],
            "result": {
                "serverInfo": {
                    "name": "fake-prism-server",
                    "version": "1.0.0"
                },
                "capabilities": {
                    "tools": {}
                }
            }
        })
        continue
    if request.get("method") == "notifications/initialized":
        continue
    if request.get("method") != "tools/call":
        send({
            "jsonrpc": "2.0",
            "id": request.get("id"),
            "error": {
                "code": -32601,
                "message": "Unsupported method"
            }
        })
        continue

    name = request["params"]["name"]
    arguments = request["params"].get("arguments", {})
    if name == "source_bridge_claim":
        if claimed_once:
            text = "No pending bridge requests matched the requested filters."
        else:
            claimed_once = True
            text = "📮 Claimed bridge requests\n\n" + json.dumps(load_claims())
        send({
            "jsonrpc": "2.0",
            "id": request["id"],
            "result": {
                "content": [
                    {
                        "type": "text",
                        "text": text
                    }
                ],
                "isError": False
            }
        })
        continue

    if name == "source_bridge_submit":
        append_submit(arguments)
        send({
            "jsonrpc": "2.0",
            "id": request["id"],
            "result": {
                "content": [
                    {
                        "type": "text",
                        "text": "submitted"
                    }
                ],
                "isError": False
            }
        })
        continue

    send({
        "jsonrpc": "2.0",
        "id": request["id"],
        "error": {
            "code": -32601,
            "message": f"Unsupported tool {name}"
        }
    })
