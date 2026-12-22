// Test only (SPB-193): passes everything to Studio Pro's MCP port, holding each tools/call for 8 s, so a client with a
// shorter limit times out for real. node slow-relay.mjs <listen> <studio pro port>; stops itself after 4 minutes.
import http from "node:http";
const [listen, to] = process.argv.slice(2).map(Number);
http.createServer((q, a) => {
  const body = []; q.on("data", (c) => body.push(c)).on("end", () => {
    const b = Buffer.concat(body);
    const send = () => { const r = http.request({ host: "localhost", port: to, path: q.url, method: q.method, headers: { ...q.headers, host: `localhost:${to}` } }, (s) => { a.writeHead(s.statusCode, s.headers); s.pipe(a); }); r.on("error", () => a.destroy()); r.end(b); };
    b.includes('"tools/call"') ? setTimeout(send, 8000) : send();
  });
}).listen(listen, "127.0.0.1");
setTimeout(() => process.exit(0), 240000);
