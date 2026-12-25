#!/usr/bin/env python3
"""Local bridge helper for IZSuite's Power button (run on Amer's PC).

IZSuite runs in the browser and cannot write files, so this tiny localhost
server receives the Markdown power request, saves it under
~/.config/muse-desktop/bridge/power-requests/, and queues a short message
in the Muse Desktop Tailscale bridge outbox. Muse (on the VM) polls that
outbox, fetches the Markdown file, inspects every map, and appends the
reply to bridge/inbox.jsonl; this helper serves that reply back to the
Power panel, which polls /reply.

Run:  python3 tools/muse_power_bridge.py     (binds 127.0.0.1:8765 only)
"""
import json
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BRIDGE = Path.home() / ".config" / "muse-desktop" / "bridge"
REQUESTS = BRIDGE / "power-requests"
MAX_BODY = 12 * 1024 * 1024


def queue_power(markdown: str, project_name: str, total_maps: int) -> str:
    REQUESTS.mkdir(parents=True, exist_ok=True)
    msg_id = uuid.uuid4().hex
    path = REQUESTS / f"{msg_id}.md"
    path.write_text(markdown)
    entry = {
        "id": msg_id,
        "ts": time.time(),
        "chat_id": "izsuite-power",
        "chat_title": "IZSuite Power",
        "kind": "izsuite-power",
        "content": (
            f"IZSuite Power request for project '{project_name}' "
            f"({total_maps} defined maps). The full Markdown instruction "
            f"file with EVERY map is on this PC at {path}. Fetch it with "
            f"bridge.py fetch-file, inspect all maps, and reply with the "
            f"grouped power steps exactly as the file instructs."
        ),
        "audio": "",
        "duration": 0,
        "model": "",
        "history": [],
        "request_file": str(path),
        "project_name": project_name,
        "total_maps": total_maps,
    }
    BRIDGE.mkdir(parents=True, exist_ok=True)
    with open(BRIDGE / "outbox.jsonl", "a") as f:
        f.write(json.dumps(entry) + "\n")
    return msg_id


def find_reply(msg_id: str):
    try:
        lines = (BRIDGE / "inbox.jsonl").read_text().splitlines()
    except Exception:
        return None
    for line in lines:
        try:
            row = json.loads(line)
        except Exception:
            continue
        if row.get("reply_to") == msg_id and row.get("content"):
            return row["content"]
    return None


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("access-control-allow-origin", "*")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("access-control-allow-origin", "*")
        self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")
        self.send_header("access-control-allow-headers", "content-type")
        self.end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/health":
            return self._json(200, {"ok": True, "service": "izsuite-muse-power-bridge"})
        if url.path == "/reply":
            msg_id = (parse_qs(url.query).get("id") or [""])[0]
            return self._json(200, {"reply": find_reply(msg_id)})
        return self._json(404, {"error": "not found"})

    def do_POST(self):
        if urlparse(self.path).path != "/power":
            return self._json(404, {"error": "not found"})
        length = int(self.headers.get("content-length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self._json(413, {"error": "bad size"})
        try:
            data = json.loads(self.rfile.read(length))
            markdown = str(data["markdown"])
            if "# Muse Power request" not in markdown:
                raise ValueError("not a Muse Power request")
        except Exception as e:
            return self._json(400, {"error": str(e)})
        msg_id = queue_power(
            markdown,
            str(data.get("project_name") or "")[:200],
            int(data.get("total_maps") or 0),
        )
        return self._json(200, {"id": msg_id, "queued": True})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print("IZSuite Muse Power bridge on http://127.0.0.1:8765 (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
