/**
 * S1 — the stylesheet pipeline inside `vite dev`. Loaded by vite.config.ts (SEGMENT_PLUGINS) with
 * plain Node, never inside Vitest; so erasable-only TypeScript and explicit `.ts` imports.
 *
 * What it does, per dev server:
 *   - compiles the checkout's `deployment/sass/main.scss` in place with Mendix's own Sass and
 *     Studio Pro's flags (theme/sass.ts) into `ui/.cache/theme/dev-…/theme.compiled.css`;
 *   - watches `themesource/**\/*.scss`, `theme/web/*.scss`, `deployment/sass/*.scss` and
 *     recompiles on change, then tells every page over Vite's HMR socket, which swaps the
 *     `<link>` in place (theme/client.ts) — no reload;
 *   - watches `deployment/web/dist/widgets.css` (rebuilt by Studio Pro's F5) the same way;
 *   - serves everything under one URL namespace that mirrors the Mendix web root, so every
 *     relative `url()` in both sheets resolves without rewriting.
 *
 * URLs (the stable contract — see theme/client.ts for the page-side API):
 *
 *   /@mirror/dist/widgets.css      checkout deployment/web/dist/widgets.css, byte for byte  (FIRST)
 *   /@mirror/theme.css             the compiled theme; the Google Inter import rewritten      (SECOND)
 *   /@mirror/dist/<path>           deployment/web/dist/<path>   (widgets.css's relative assets)
 *   /@mirror/fonts/<path>          deployment/web/fonts/<path>  (the theme's `./fonts/…`)
 *   /@mirror/resources/<path>      deployment/web/resources/<path>  (the theme's `resources/…`)
 *   /resources/<path>              deployment/web/resources/<path>  (the theme's absolute `/resources/fonts/poppins/…`)
 *   /@mirror/inter/inter.css?wght= Inter @font-face rules from @fontsource/inter (theme/inter.ts)
 *   /@mirror/inter/files/<name>    the Inter font files
 *   /@mirror/status.json           pipeline state (MirrorThemeStatus below)
 *
 * The one serve-time change to the compiled bytes is the Inter import (theme/inter.ts). The
 * compile output itself is untouched, which is what `css:verify` compares.
 */
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, rmSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { constants as osConstants } from "node:os";
import { extname, resolve } from "node:path";
import { watch, type FSWatcher } from "chokidar";
import type { Plugin, ViteDevServer } from "vite";
import { isInside, loadConfig, type MirrorConfig } from "../src/config.ts";
import { interFaceCss, interFile, remoteUrls, rewriteInterImport } from "./inter.ts";
import { compileThemeCached } from "./sass-cache.ts";
import { assertSassInstalled, cacheDirFor, pruneStaleCacheDirs, sassPathsFrom } from "./sass.ts";
import { isThemeScss, SCSS_ROOTS, toCheckoutRel } from "./sources.ts";

/** HMR event: server → page, after a sheet changed. Payload: MirrorStylesheetEvent. */
export const STYLESHEET_EVENT = "mirror:stylesheet";
/** HMR handshake: page → server `mirror:hello`, server → that page `mirror:hello-ack` with current versions. */
export const HELLO_EVENT = "mirror:hello";
export const HELLO_ACK_EVENT = "mirror:hello-ack";

/** Coalesces an editor's burst of file events into one compile. */
const DEBOUNCE_MS = 40;

/**
 * The dev server's compiles run above normal priority: the edit → see loop is interactive, and
 * a full compile (~0.65 s idle) is CPU-bound, so under load (Studio Pro, a test run) it is the
 * scheduler, not Sass, that decides how long the designer waits. MIRROR_SASS_PRIORITY
 * (`normal` | `above-normal` | `high`) overrides it.
 */
const SASS_PRIORITY: number = (() => {
  const p = osConstants.priority;
  const byName: Record<string, number> = { normal: p.PRIORITY_NORMAL, "above-normal": p.PRIORITY_ABOVE_NORMAL, high: p.PRIORITY_HIGH };
  return byName[process.env.MIRROR_SASS_PRIORITY ?? "above-normal"] ?? p.PRIORITY_ABOVE_NORMAL;
})();

export interface MirrorThemeStatus {
  checkout: string;
  checkoutOverridden: boolean;
  theme: {
    /** Increments after every compile (successful or not). 0 until the first finishes. */
    version: number;
    ok: boolean;
    /** Sass's error text when !ok (the served sheet is then Sass's `--error-css` stylesheet, as in Studio Pro). */
    error: string | null;
    compiledAt: string | null;
    durationMs: number | null;
    bytes: number;
    /** Checkout-relative SCSS files whose change triggered this compile (empty for the initial one). */
    trigger: string[];
    compiling: boolean;
    /**
     * True when nothing is compiling, debouncing or queued: the served sheet reflects every file
     * event received so far. (An event the OS has not delivered yet is, by definition, not received.)
     */
    settled: boolean;
    /**
     * Per SCSS file (checkout-relative): sha1 of the content read by the most recent compile that
     * file triggered — hashed before and after Sass ran; `unstable:<sha1>` when it changed during
     * that compile (its next event recompiles it). This says WHICH content a compile saw, not just
     * that one ran: whoever wrote a file can wait for `settled && inputs[file] === sha1(written)`.
     */
    inputs: Record<string, string>;
    /** The last compiles, oldest first (at most HISTORY_SIZE). */
    history: CompileRecord[];
    /** How many Google Inter imports were rewritten to the local face sheet. */
    interRewritten: number;
    /** Remote url()s still in the served sheet — each would hit the network. */
    remoteUrls: string[];
  };
  widgets: { version: number; path: string; mtime: string | null };
  /** True once the file watchers are ready: an edit after this is picked up. */
  watching: boolean;
}

export interface CompileRecord {
  version: number;
  trigger: string[];
  /** sha1 per trigger file, as in `MirrorThemeStatus.theme.inputs`. */
  inputs: Record<string, string>;
  startedAt: string;
  durationMs: number | null;
  ok: boolean;
}

/** How many compiles `status.theme.history` keeps. */
const HISTORY_SIZE = 20;

/** sha1 of a file's bytes, or `missing`. */
function hashFile(abs: string): string {
  try {
    return createHash("sha1").update(readFileSync(abs)).digest("hex");
  } catch {
    return "missing";
  }
}

export interface MirrorStylesheetEvent {
  sheet: "theme" | "widgets";
  version: number;
  ok: boolean;
  error: string | null;
  durationMs: number | null;
  trigger: string[];
}

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".eot": "application/vnd.ms-fontobject",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

function send(res: ServerResponse, status: number, type: string, body: string | Buffer): void {
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

/** Streams `rel` from `base`, refusing anything that escapes it. Returns false when there is no such file. */
function sendFileUnder(res: ServerResponse, base: string, rel: string): boolean {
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
  res.setHeader("Content-Type", CONTENT_TYPES[extname(abs).toLowerCase()] ?? "application/octet-stream");
  res.setHeader("Content-Length", String(size));
  res.setHeader("Cache-Control", "no-store");
  createReadStream(abs).pipe(res);
  return true;
}

function startPipeline(server: ViteDevServer, cfg: MirrorConfig): { stop: () => Promise<void> } {
  const logger = server.config.logger;
  const paths = sassPathsFrom(cfg);
  pruneStaleCacheDirs(cfg.uiRoot);
  const outDir = cacheDirFor(cfg.uiRoot, "dev", cfg.checkout);
  const widgetsPath = resolve(cfg.deploymentWeb, "dist", "widgets.css");
  const fontsDir = resolve(cfg.deploymentWeb, "fonts");
  const resourcesDir = resolve(cfg.deploymentWeb, "resources");
  const distDir = resolve(cfg.deploymentWeb, "dist");

  let servedCss: string | null = null;
  const status: MirrorThemeStatus = {
    checkout: cfg.checkout,
    checkoutOverridden: cfg.checkoutOverridden,
    theme: {
      version: 0,
      ok: false,
      error: null,
      compiledAt: null,
      durationMs: null,
      bytes: 0,
      trigger: [],
      compiling: false,
      settled: false,
      inputs: {},
      history: [],
      interRewritten: 0,
      remoteUrls: [],
    },
    widgets: { version: 1, path: widgetsPath, mtime: null },
    watching: false,
  };
  try {
    status.widgets.mtime = new Date(statSync(widgetsPath).mtimeMs).toISOString();
  } catch {
    status.widgets.mtime = null;
  }

  // ---- compile loop: one compile at a time; changes during a compile queue exactly one more ----
  let pending = new Set<string>();
  let queued = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let firstDone: () => void = () => undefined;
  const firstCompile = new Promise<void>((r) => (firstDone = r));

  const runCompile = async (trigger: string[]): Promise<void> => {
    status.theme.compiling = true;
    const startedAt = new Date().toISOString();
    // Which content this compile reads: hash each trigger file before Sass runs and again after.
    const before = new Map(trigger.map((rel) => [rel, hashFile(resolve(cfg.checkout, rel))]));
    const recordInputs = (): Record<string, string> => {
      const seen: Record<string, string> = {};
      for (const rel of trigger) {
        const after = hashFile(resolve(cfg.checkout, rel));
        seen[rel] = after === before.get(rel) ? after : `unstable:${after}`;
        status.theme.inputs[rel] = seen[rel];
      }
      return seen;
    };
    const record = (inputs: Record<string, string>) => {
      status.theme.history.push({
        version: status.theme.version,
        trigger,
        inputs,
        startedAt,
        durationMs: status.theme.durationMs,
        ok: status.theme.ok,
      });
      if (status.theme.history.length > HISTORY_SIZE) status.theme.history.shift();
    };
    try {
      assertSassInstalled(paths);
      const r = await compileThemeCached(paths, outDir, { config: cfg, priority: SASS_PRIORITY });
      if (stopped) return;
      const inputs = recordInputs();
      const raw = r.css ? r.css.toString("utf8") : null;
      if (raw !== null) {
        const { css, rewritten } = rewriteInterImport(raw);
        servedCss = css;
        status.theme.interRewritten = rewritten;
        status.theme.remoteUrls = remoteUrls(css);
        status.theme.bytes = r.css ? r.css.length : 0;
      }
      status.theme.ok = r.ok;
      status.theme.error = r.ok ? null : r.stderr || `sass exited ${r.exitCode}`;
      status.theme.durationMs = r.durationMs;
      status.theme.compiledAt = new Date().toISOString();
      status.theme.trigger = trigger;
      status.theme.version++;
      record(inputs);
      if (r.ok) {
        logger.info(`[mirror] theme ${r.fromCache ? "from cache" : "compiled"} in ${r.durationMs} ms${trigger.length ? ` (${trigger.join(", ")})` : ""}`, { timestamp: true });
        if (status.theme.remoteUrls.length) {
          logger.warn(`[mirror] the served theme still loads from the network: ${status.theme.remoteUrls.join(" ")}`);
        }
      } else {
        logger.error(`[mirror] sass failed (the page shows Sass's error sheet, as Studio Pro does):\n${status.theme.error}`);
      }
    } catch (err) {
      status.theme.ok = false;
      status.theme.error = (err as Error).message;
      status.theme.durationMs = null;
      status.theme.trigger = trigger;
      status.theme.version++;
      record(recordInputs());
      logger.error(`[mirror] theme compile could not run: ${(err as Error).message}`);
    } finally {
      status.theme.compiling = false;
    }
    const event: MirrorStylesheetEvent = {
      sheet: "theme",
      version: status.theme.version,
      ok: status.theme.ok,
      error: status.theme.error,
      durationMs: status.theme.durationMs,
      trigger,
    };
    server.ws.send(STYLESHEET_EVENT, event);
  };

  const pump = async (): Promise<void> => {
    while (!stopped && (pending.size > 0 || queued)) {
      const trigger = [...pending].sort();
      pending = new Set();
      queued = false;
      await runCompile(trigger);
    }
  };
  let running: Promise<void> | null = null;
  const schedule = (rel: string | null) => {
    if (stopped) return;
    if (rel) pending.add(rel);
    else queued = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (running) return; // the running pump picks the new work up when its compile ends
      running = pump().finally(() => {
        running = null;
        if (pending.size > 0 || queued) schedule(null);
      });
    }, DEBOUNCE_MS);
  };

  // Initial compile, right away (not debounced).
  running = runCompile([]).finally(() => {
    running = null;
    firstDone();
    if (pending.size > 0 || queued) schedule(null);
  });

  // ---- watchers ----
  const watchers: FSWatcher[] = [];
  const scssWatcher = watch(
    SCSS_ROOTS.map((r) => resolve(cfg.checkout, r.dir)),
    {
      ignoreInitial: true,
      ignored: (p: string, stats) => {
        const rel = toCheckoutRel(cfg.checkout, p);
        if (stats?.isFile()) return !isThemeScss(rel);
        if (stats?.isDirectory()) {
          // theme/web and deployment/sass are flat: never descend into their subfolders.
          return SCSS_ROOTS.some((r) => !r.recursive && rel.startsWith(`${r.dir}/`));
        }
        return false;
      },
    },
  );
  const onScss = (abs: string) => {
    const rel = toCheckoutRel(cfg.checkout, abs);
    if (isThemeScss(rel)) schedule(rel);
  };
  scssWatcher.on("add", onScss).on("change", onScss).on("unlink", onScss);
  watchers.push(scssWatcher);

  const widgetsWatcher = watch(widgetsPath, { ignoreInitial: true });
  const onWidgets = () => {
    status.widgets.version++;
    try {
      status.widgets.mtime = new Date(statSync(widgetsPath).mtimeMs).toISOString();
    } catch {
      status.widgets.mtime = null;
    }
    const event: MirrorStylesheetEvent = {
      sheet: "widgets",
      version: status.widgets.version,
      ok: true,
      error: null,
      durationMs: null,
      trigger: ["deployment/web/dist/widgets.css"],
    };
    server.ws.send(STYLESHEET_EVENT, event);
  };
  widgetsWatcher.on("add", onWidgets).on("change", onWidgets);
  watchers.push(widgetsWatcher);

  let readyCount = 0;
  for (const w of watchers) {
    w.on("ready", () => {
      readyCount++;
      if (readyCount === watchers.length) status.watching = true;
    });
    w.on("error", (err) => logger.error(`[mirror] watcher: ${String(err)}`));
  }

  // ---- HMR handshake: a page says hello, gets the current versions back ----
  server.ws.on(HELLO_EVENT, (_data, client) => {
    client.send(HELLO_ACK_EVENT, { theme: status.theme.version, widgets: status.widgets.version });
  });

  // ---- HTTP ----
  server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
    const url = req.url ?? "";
    const q = url.indexOf("?");
    const path = q >= 0 ? url.slice(0, q) : url;
    const query = new URLSearchParams(q >= 0 ? url.slice(q + 1) : "");
    if (req.method !== "GET" && req.method !== "HEAD") return next();

    if (path.startsWith("/resources/")) {
      // The theme's absolute `/resources/…` URLs (the Poppins faces). Only files that exist — and a
      // 404 of our own otherwise: passed on, a font request (Accept: */*) gets Vite's SPA fallback,
      // index.html with 200, and a missing file would look served.
      if (sendFileUnder(res, resourcesDir, path.slice("/resources/".length))) return;
      return send(res, 404, "text/plain; charset=utf-8", `not found: ${path}`);
    }
    if (!path.startsWith("/@mirror/")) return next();
    const rest = path.slice("/@mirror/".length);

    if (rest === "theme.css") {
      firstCompile.then(
        () => {
          if (servedCss === null) send(res, 503, "text/plain; charset=utf-8", `theme not compiled: ${status.theme.error ?? "unknown error"}`);
          else send(res, 200, "text/css; charset=utf-8", servedCss);
        },
        (err: unknown) => next(err),
      );
      return;
    }
    if (rest === "status.json") {
      // After the first compile, so a page's first read names the version its sheet will get.
      void firstCompile.then(() => {
        status.theme.settled = !status.theme.compiling && running === null && timer === null && pending.size === 0 && !queued;
        send(res, 200, "application/json; charset=utf-8", JSON.stringify(status, null, 2));
      });
      return;
    }
    if (rest === "inter/inter.css") {
      const weights = (query.get("wght") ?? "400").split(",").filter(Boolean);
      try {
        return send(res, 200, "text/css; charset=utf-8", interFaceCss(cfg.uiRoot, weights));
      } catch (err) {
        return send(res, 404, "text/plain; charset=utf-8", (err as Error).message);
      }
    }
    if (rest.startsWith("inter/files/")) {
      const file = interFile(cfg.uiRoot, rest.slice("inter/files/".length));
      if (file) {
        const body = readFileSync(file);
        return send(res, 200, CONTENT_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", body);
      }
    }
    if (rest.startsWith("dist/") && sendFileUnder(res, distDir, rest.slice("dist/".length))) return;
    if (rest.startsWith("fonts/") && sendFileUnder(res, fontsDir, rest.slice("fonts/".length))) return;
    if (rest.startsWith("resources/") && sendFileUnder(res, resourcesDir, rest.slice("resources/".length))) return;
    return send(res, 404, "text/plain; charset=utf-8", `not found: ${path}`);
  });

  return {
    async stop() {
      if (stopped) return;
      stopped = true;
      if (timer) clearTimeout(timer);
      await Promise.allSettled(watchers.map((w) => w.close()));
      await running?.catch(() => undefined);
      rmSync(outDir, { recursive: true, force: true });
    },
  };
}

const mirrorThemePlugin: Plugin = {
  name: "mirror:theme",
  apply: "serve",
  configureServer(server) {
    // Read the config per server (not at import): the module is imported once per process,
    // and a test may point MIRROR_CHECKOUT at a different temporary copy for each server.
    const cfg = loadConfig();
    const pipeline = startPipeline(server, cfg);
    const close = server.close.bind(server);
    server.close = async () => {
      await pipeline.stop();
      return close();
    };
    server.httpServer?.once("close", () => void pipeline.stop());
  },
};

export default mirrorThemePlugin;
