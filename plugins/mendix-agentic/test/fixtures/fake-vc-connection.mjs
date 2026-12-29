// A stand-in Studio Pro connection that commits and pushes for real in a checkout, in a process of its own (commit.mjs is run with
// spawnSync). Usage: node fake-vc-connection.mjs <checkout> <log> <ok | late>. late: the commit gets the connection's time-out and
// lands 3 s after it. Says its port on the first line, and logs each handler it was sent.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
const [dir, log, how] = process.argv.slice(2), g = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "pipe" });
const commit = (m) => { g("add", "-A"); g("commit", "-q", "-m", m); g("notes", "--ref=mx_metadata", "add", "-m", "{}", "HEAD"); };
const server = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => {
  const m = JSON.parse(b), n = m.params?.name, a = m.params?.arguments; if (m.id === undefined) return r.writeHead(202).end();
  let text = "No errors found.", isError = false;
  if (n === "query_handlers") text = JSON.stringify({ handlers: [{ name: "vc_commit" }, { name: "vc_push" }] });
  else if (n === "read_file") text = "{}";
  else if (n === "execute_handler") {
    fs.appendFileSync(log, `${a.name}\n`);
    if (a.name === "vc_push") { g("push", "-q", "origin", "HEAD", "refs/notes/mx_metadata"); text = "Push succeeded."; }
    else if (how === "late") { isError = true; text = "Error invoking tool 'vc_commit': Request did not receive a response within the configured timeout."; setTimeout(() => commit(a.payload.message), 3000); }
    else { commit(a.payload.message); text = "Committed successfully."; }
  }
  const result = m.method === "initialize" ? { serverInfo: { version: "11.15.0" } } : m.method === "tools/list" ? { tools: [{ name: "execute_handler" }, { name: "query_handlers" }] } : { content: [{ type: "text", text }], isError };
  r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
}); });
server.keepAliveTimeout = 60000;
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
setTimeout(() => process.exit(0), 180000);
