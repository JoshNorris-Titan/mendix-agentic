// Serves the box's review pages (config.mjs servedDir) on 127.0.0.1 only. Josh reaches them through the ssh
// forward; nothing on the network can. GET and HEAD for files inside the served folder, plus two calls for the
// Approve button on each page (approve.js):
//   GET  /status?ticket=X              the plan approval and whether it still matches
//   POST /approve {ticket, gate, hash}  records the approval in the plan file (approvals.mjs), only when
//                                      hash (what the page showed) is still what's there
// Every request must name this machine as its Host (127.0.0.1 or localhost), so a web page elsewhere that points its
// own name at the forward (DNS rebinding) is refused. /approve only takes a request a browser makes from the page
// itself (Origin is this server, Sec-Fetch-Site same-origin). Pages are served with a Content-Security-Policy that
// runs only this server's scripts and the pinned CDN libraries, so HTML inside a plan can't run a script.
// Nobody signs in here, so who pressed Approve isn't known, and nothing written about an approval names anyone (SPB-307).
// A program on the box could still fake all of this; it stops an approval by mistake, not on purpose.
// Starting it also lists the workspace on this machine (setup-ids.mjs), so the workspace doctor and setup.mjs elsewhere see
// its review port, one set up before SPB-140 included.
// Usage: node serve.mjs
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { cfg, record, status, validTicket } from "./approvals.mjs";
import { listWorkspace } from "./setup-ids.mjs";

const root = path.resolve(cfg.servedDir);
fs.mkdirSync(root, { recursive: true });
listWorkspace(cfg.workspace); // best effort
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png",
  ".jpg": "image/jpeg", ".webm": "video/webm", ".mp4": "video/mp4", ".vtt": "text/vtt; charset=utf-8", ".json": "application/json" };
const CSP = "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; style-src 'self' https://fonts.googleapis.com; " +
  "font-src https://fonts.gstatic.com; img-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
const json = (res, code, body) => res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
const log = (msg) => fs.appendFileSync(path.join(root, "..", "approvals.log"), `${new Date().toISOString()} ${msg}\n`);

http.createServer((req, res) => {
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? "")) { res.writeHead(421).end(); return; }
  const url = new URL(req.url, "http://x");
  if (req.method === "GET" && url.pathname === "/status") {
    const ticket = url.searchParams.get("ticket");
    if (!validTicket(ticket)) return json(res, 400, { error: "bad ticket" });
    return json(res, 200, { plan: status(ticket, "plan") });
  }
  if (req.method === "POST" && url.pathname === "/approve") {
    const origin = req.headers.origin, site = req.headers["sec-fetch-site"];
    if (origin !== `http://${req.headers.host}` || site !== "same-origin") {
      log(`REFUSED approve: origin=${origin} sec-fetch-site=${site} ua=${req.headers["user-agent"]}`);
      return json(res, 403, { error: "approvals are only taken from the review page in a browser" });
    }
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 1000) req.destroy(); });
    req.on("end", () => {
      try {
        const { ticket, gate, hash } = JSON.parse(body);
        const ua = String(req.headers["user-agent"] ?? "").replace(/[`\n\r·]/g, "").slice(0, 120);
        const r = record(ticket, gate, hash, `browser: ${ua}`);
        log(`APPROVED ${ticket} ${gate}, by whom isn't known; ua=${ua}`);
        json(res, 200, r);
      } catch (e) {
        log(`REFUSED approve: ${e.message}`);
        json(res, e.code === 409 ? 409 : 400, { error: e.message });
      }
    });
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.resolve(root, "." + rel);
  // refuse anything that resolves outside the served folder
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "content-type": "text/plain" }).end("Not found"); return; }
    const type = types[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": type, "content-length": st.size, "cache-control": "no-store",
      "x-content-type-options": "nosniff", ...(type.startsWith("text/html") && { "content-security-policy": CSP }) });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}).listen(cfg.reviewPort, "127.0.0.1", () => console.log(`review pages from ${root} on 127.0.0.1:${cfg.reviewPort}`));
