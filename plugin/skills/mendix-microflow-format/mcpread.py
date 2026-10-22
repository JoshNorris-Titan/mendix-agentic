"""Read a microflow from the Studio Pro MCP server over HTTP.

Reads only. Writes deliberately go through the agent's ped_update_document so the
pre-write checkpoint hook still fires — a script writing directly would bypass it.

    python mcpread.py Main.ACT_ApprovalHelper_Reject > flow.json

The endpoint comes from, in order: MENDIX_MCP_ENDPOINT; the mcpPort in the starter
workspace's .claude/mendix-project.json (CLAUDE_PROJECT_DIR, else the current folder);
port 7782 as a last resort.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.request


def _default_endpoint() -> str:
    if os.environ.get("MENDIX_MCP_ENDPOINT"):
        return os.environ["MENDIX_MCP_ENDPOINT"]
    root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    try:
        with open(os.path.join(root, ".claude", "mendix-project.json"), encoding="utf-8") as f:
            port = json.load(f).get("mcpPort")
        if port:
            return f"http://localhost:{port}/mcp"
    except (OSError, ValueError):
        pass
    return "http://localhost:7782/mcp"


ENDPOINT = _default_endpoint()
PROTOCOL = "2024-11-05"


class Client:
    def __init__(self, endpoint: str = ENDPOINT):
        self.endpoint = endpoint
        self.session: str | None = None
        self._id = 0

    def _post(self, payload: dict) -> tuple[dict | None, dict]:
        body = json.dumps(payload).encode()
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self.session:
            headers["Mcp-Session-Id"] = self.session
        req = urllib.request.Request(self.endpoint, data=body, headers=headers)
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read().decode("utf-8", "replace")
            info = dict(resp.headers)
        if not raw.strip():
            return None, info
        # Streamable HTTP may answer as SSE; take the last data: line.
        if raw.lstrip().startswith("event:") or "\ndata:" in raw or raw.startswith("data:"):
            chunks = [ln[5:].strip() for ln in raw.splitlines() if ln.startswith("data:")]
            raw = chunks[-1] if chunks else "{}"
        return json.loads(raw), info

    def call(self, method: str, params: dict | None = None, notify: bool = False):
        payload = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            payload["params"] = params
        if not notify:
            self._id += 1
            payload["id"] = self._id
        result, info = self._post(payload)
        if self.session is None:
            self.session = info.get("Mcp-Session-Id") or info.get("mcp-session-id")
        if result and "error" in result:
            raise RuntimeError(result["error"])
        return (result or {}).get("result")

    def connect(self) -> dict:
        info = self.call("initialize", {
            "protocolVersion": PROTOCOL,
            "capabilities": {},
            "clientInfo": {"name": "mfformat-reader", "version": "1"},
        })
        self.call("notifications/initialized", {}, notify=True)
        return info

    def tool(self, name: str, arguments: dict):
        out = self.call("tools/call", {"name": name, "arguments": arguments})
        for block in (out or {}).get("content", []):
            if block.get("type") == "text":
                text = block["text"]
                if text.startswith("ERROR:"):
                    raise RuntimeError(text)
                try:
                    return json.loads(text)
                except json.JSONDecodeError:
                    return text
        return out


def read_paths(client: Client, name: str, paths: list[str]) -> dict:
    out = client.tool("ped_read_document", {
        "documentType": "Microflows$Microflow",
        "documentName": name,
        "paths": paths,
    })
    # Entries without a "result" are paths the server could not resolve — e.g.
    # /flows/N/line on an AnnotationFlow, which carries no line. Skip them rather
    # than failing the whole document.
    return {r["path"]: r["result"] for r in out["results"] if "result" in r}


CAPTION_DEEP = {
    "Microflows$MicroflowCallAction": "microflowCall",
    "Microflows$RetrieveAction": "retrieveSource",
}


def fetch(name: str) -> dict:
    """Full node/flow dump, following the nested reads captions and cases need."""
    client = Client()
    client.connect()

    base = read_paths(client, name, ["/objectCollection/objects", "/flows"])
    nodes = base["/objectCollection/objects"]
    flows = base["/flows"]

    def hydrate(container_nodes: list[dict], prefix: str) -> None:
        """Pull the sub-elements that a one-level read leaves as stubs."""
        deep: list[str] = []
        for i, node in enumerate(container_nodes):
            action = node.get("action")
            if isinstance(action, dict) and action.get("$Type") in CAPTION_DEEP:
                deep.append(f"{prefix}/objects/{i}/action/{CAPTION_DEEP[action['$Type']]}")
            if node.get("$Type") == "Microflows$LoopedActivity":
                deep.append(f"{prefix}/objects/{i}/objectCollection/objects")
        if not deep:
            return
        got = read_paths(client, name, deep)
        stem = f"{prefix}/objects/"
        for path, value in got.items():
            # Parse the index relative to THIS container. Taking the first index
            # in the path resolves a loop child to its enclosing loop instead.
            index = int(path[len(stem):].split("/")[0])
            node = container_nodes[index]
            if path.endswith("objectCollection/objects"):
                node["objectCollection"] = {"objects": value}
                hydrate(value, f"{prefix}/objects/{index}/objectCollection")
            else:
                node["action"][path.rsplit("/", 1)[-1]] = value

    hydrate(nodes, "/objectCollection")

    # Case values decide which branch keeps the main lane (Rule 10).
    cases = [f"/flows/{i}/caseValues/0" for i, f in enumerate(flows) if f.get("caseValues")]
    if cases:
        for path, value in read_paths(client, name, cases).items():
            flows[int(path.split("/flows/")[1].split("/")[0])]["caseValues"] = [value]

    # Bezier control vectors come back as a stub, so without this the emitter
    # cannot tell an already-bowed connector from an unset one and re-emits the
    # same operation on every run — formatting never converges.
    lines = [f"/flows/{i}/line" for i, f in enumerate(flows)
             if f.get("$Type") != "Microflows$AnnotationFlow"]
    if lines:
        for path, value in read_paths(client, name, lines).items():
            flows[int(path.split("/flows/")[1].split("/")[0])]["line"] = value

    return {"name": name, "nodes": nodes, "flows": flows}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        raise SystemExit(2)
    json.dump(fetch(sys.argv[1]), sys.stdout, indent=1)
