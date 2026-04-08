#!/usr/bin/env python3

from __future__ import annotations

import json
import sys

request = json.load(sys.stdin)

payload = {
    "messages": [
        {
            "ts": "1712572800.100000",
            "text": f"bridge ok for {request['request']['tool_name']}",
            "user": request["request"]["arguments"].get("channel_id", "U00000"),
            "thread_ts": "1712572800.100000",
            "request_id": request["request_id"]
        }
    ],
    "response_metadata": {
        "next_cursor": "cursor-2"
    }
}

print(json.dumps(payload))
