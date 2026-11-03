/**
 * S5 — the app shell's dev-server routes. Loaded by vite.config.ts (SEGMENT_PLUGINS) with plain
 * Node, never inside Vitest: erasable-only TypeScript, explicit `.ts` imports, no JSON imports.
 *
 *   /img/<path>                    the checkout's deployment/web/img/<path> — the compiled pages'
 *                                  static images are `img/…` relative to the app root (the page
 *                                  document sets `<base href="/">`, as the Mendix client does), e.g.
 *                                  the Titan logo in the top bar
 *   /@mirror-app/provenance.json   ./provenance.ts → Provenance: checkout, HEAD, Studio Pro's
 *                                  compile time, css:verify (with the CHANGED files), the gate
 *                                  table's build-staleness, the Mendix version check
 *
 * At start it runs the Mendix version check (src/config.ts → checkMendixVersions) and warns in the
 * terminal on a mismatch; the banner shows it on every poll.
 *
 * S1's plugin already serves /@mirror/* and /resources/*. The config is read per server, so a
 * server started with MIRROR_CHECKOUT pointed at a temporary copy serves that copy.
 */
import { createReadStream, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve } from "node:path";
import type { Plugin } from "vite";
import { checkMendixVersions, isInside, loadConfig } from "../config.ts";
import { computeProvenance } from "./provenance.ts";
import { PROVENANCE_URL } from "./routes.ts";

const IMAGE_TYPES: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function sendFile(res: ServerResponse, base: string, rel: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    return false;
  }
  const abs = resolve(base, decoded);
  if (!isInside(base, abs) || abs === resolve(base)) return false;
  let size: number;
  try {
    const st = statSync(abs);
    if (!st.isFile()) return false;
    size = st.size;
  } catch {
    return false;
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", IMAGE_TYPES[extname(abs).toLowerCase()] ?? "application/octet-stream");
  res.setHeader("Content-Length", String(size));
  res.setHeader("Cache-Control", "no-store");
  createReadStream(abs).pipe(res);
  return true;
}

const mirrorAppPlugin: Plugin = {
  name: "mirror:app",
  apply: "serve",
  configureServer(server) {
    const cfg = loadConfig();
    // The golden tests vouch for the components only on the pinned Mendix version; say so at once
    // when the project, the install or the build is another (the banner shows it too; `shot` and
    // `diff` refuse to run).
    const versions = checkMendixVersions(cfg);
    if (!versions.ok) server.config.logger.warn(`[mirror] ${versions.message}`, { timestamp: true });
    const imgDir = resolve(cfg.deploymentWeb, "img");
    server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      const url = req.url ?? "";
      const path = url.split("?")[0] ?? "";
      if (path.startsWith("/img/")) {
        if (sendFile(res, imgDir, path.slice("/img/".length))) return;
        // A 404 of our own: passed on, an image request (Accept: …*/*) gets Vite's SPA fallback —
        // index.html with 200 — and a missing image would look served (`shot` checks statuses).
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(`not found: ${path} (no such file in ${imgDir})`);
        return;
      }
      if (path === PROVENANCE_URL) {
        computeProvenance(cfg).then(
          (p) => {
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(JSON.stringify(p, null, 2));
          },
          (err: unknown) => {
            res.statusCode = 500;
            res.setHeader("Content-Type", "text/plain; charset=utf-8");
            res.end(`provenance failed: ${err instanceof Error ? err.message : String(err)}`);
          },
        );
        return;
      }
      next();
    });
  },
};

export default mirrorAppPlugin;
