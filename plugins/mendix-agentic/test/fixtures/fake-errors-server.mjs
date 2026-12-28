// A stand-in Studio Pro connection, in a process of its own (the tests run hooks with spawnSync): answers the whole-app error
// list with the file named on the command line, read each time, and says its port on the first line.
import fs from "node:fs";
import http from "node:http";
const answer = process.argv[2];
const server = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)).on("end", () => {
    const m = JSON.parse(body); if (m.id === undefined) return res.writeHead(202).end();
    const text = fs.readFileSync(answer, "utf8");
    if (text === "HANG" && m.method === "tools/call") return;
    const result = m.method === "initialize" ? { serverInfo: { name: "mendix-studio-pro", version: "11.17.0" } } : { content: [{ type: "text", text }] };
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
  });
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
setTimeout(() => process.exit(0), 180000);
