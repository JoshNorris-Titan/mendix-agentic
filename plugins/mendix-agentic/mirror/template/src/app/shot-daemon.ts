/**
 * THE SHOT DAEMON — one dev server and one Chromium, kept alive across `shot` invocations.
 *
 * WHY. Measured on this host: a one-page `shot` costs ~34 s, of which ~27 s is startup — a Vite
 * server with a fresh private optimizer cache, a full Atlas Sass compile, a Chromium launch —
 * against ~7 s of marginal work per page. A human editing SCSS sees the change in 1.8 s through
 * hot-swap. An agent cannot look at a browser, so `shot` IS its eye, and it paid that 27 s on every
 * single look. The daemon holds the session open so the second look costs what the work costs.
 *
 *   npm run shot -- --serve            # foreground; Ctrl-C to stop
 *   npm run shot -- Shop.Order_Overview # uses the daemon when one is running
 *   npm run shot -- Shop.Order_Overview --no-daemon
 *
 * THE STALENESS CONTRACT, which is the whole reason this file is careful. A daemon that quietly
 * serves a shot from an old checkout, an old theme pipeline or an old widget registry is worse than
 * no daemon: it hands back a screenshot that looks right and is not. So:
 *
 *  - The daemon records a FINGERPRINT of everything that (a) is loaded into its Node process at
 *    startup and (b) can change what a shot looks like OR how it is JUDGED: src/app/**, theme/**,
 *    src/config.ts, vite.config.ts, the page registry, .claude/mendix-project.json, package-lock.json, and
 *    the two Node-side constant modules a shot's verdict is built out of — src/data/unresolved.ts
 *    (the marker query) and src/context.ts (USER_ROLES) — plus the identity of the checkout, the
 *    Mendix version and the shots directory. The client recomputes it and REFUSES to use a daemon
 *    whose fingerprint differs, naming what moved. It does not silently fall back to an inline
 *    shot, because then you would not know which one answered you.
 *  - What is deliberately NOT in the fingerprint: src/pages/**, fixtures/** (since 2026-09-19 a
 *    page with no `src/pages/*.tsx` is rendered from its fixture by src/pages/render.tsx, so the
 *    fixture is page CONTENT — and fixtures/data/sample.json is rewritten by every `seed:all`),
 *    src/components/**, the rest of src/data/** and the checkout's SCSS. Those are served to the
 *    BROWSER by Vite, which re-transforms them on change, so they cannot go stale in a live
 *    session — and they are exactly the files a Gate 2 session edits all day. Including them would
 *    make the daemon useless.
 *  - THAT ARGUMENT COVERS THE BROWSER HALF ONLY, and the Node half of the same process is not
 *    covered by it (fixed 2026-09-19). A Node-side `import` of one of those files is evaluated
 *    ONCE, at daemon start, and never again — so anything in the daemon's own process that reads
 *    such a file must read it FROM DISK PER REQUEST, or be fingerprinted. The sample data was
 *    neither: the browser rendered a page with the bindings added minutes ago while shot-core's
 *    `hasSampleData` still answered from the dataset imported at startup, which switched the
 *    unresolved-marker refusal OFF — a page covered in markers written as a PNG with exit 0, where
 *    the same command with `--no-daemon` exits 1.
 *  - Theme freshness is already per-shot: shot-core re-reads /@mirror/status.json before every
 *    shot and refuses on an unsettled or failed compile. A long-lived server does not weaken that.
 *  - The sample data (`hasSampleData` AND `readRoleDefaults`), the role-gate table and the role
 *    defaults are read from disk PER REQUEST, inside the daemon, for that reason.
 *
 * The socket is bound to 127.0.0.1 and every request must carry a token written into the daemon
 * file (mode 0600), so another local process cannot drive this session or read what it shot.
 */
import { createHash } from "node:crypto";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readdirSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Io } from "./cli.ts";
import { shotRoot, SHOTS_DIR_ENV, type MirrorSession } from "./shot-core.ts";
import { loadConfig, type MirrorConfig } from "../config.ts";

/** Bumped whenever the request/response shape or the fingerprint's inputs change. */
export const DAEMON_PROTOCOL = 2;

/** Where the running daemon advertises itself. Beside the shots it writes, so a redirected
 * MIRROR_SHOTS_DIR gets its own daemon rather than silently sharing one. */
export function daemonFile(cfg: MirrorConfig): string {
  return resolve(shotRoot(cfg), ".daemon.json");
}

export interface DaemonRecord {
  protocol: number;
  port: number;
  pid: number;
  token: string;
  fingerprint: string;
  startedAt: string;
  checkout: string;
  shotRoot: string;
}

const HERE = resolve(fileURLToPath(new URL(".", import.meta.url)));

/**
 * Files whose contents are baked into the daemon's Node process at startup, or which decide how the
 * dev server itself is built. A change to any of them means the running daemon is the wrong code.
 */
function fingerprintInputs(cfg: MirrorConfig): string[] {
  const dirs = [HERE, resolve(cfg.uiRoot, "theme")];
  const files: string[] = [
    resolve(cfg.uiRoot, "src", "config.ts"),
    resolve(cfg.uiRoot, "vite.config.ts"),
    resolve(cfg.uiRoot, "src", "pages", "registry.ts"),
    resolve(cfg.uiRoot, "src", "pages", "pages.ts"),
    // The two modules OUTSIDE src/app that shot-core imports and builds a shot's verdict out of:
    // the unresolved-marker query and the role list. They are code, not content — nothing
    // regenerates them and no Gate 2 session edits them — so they are fingerprinted rather than
    // re-read per request: a daemon holding a different marker query is judging shots by rules
    // this client does not have.
    resolve(cfg.uiRoot, "src", "data", "unresolved.ts"),
    resolve(cfg.uiRoot, "src", "context.ts"),
    // The dependency tree the daemon is RUNNING. A `git pull` + `npm ci` that moves React,
    // Playwright, pngjs or Vite leaves a warm daemon serving shots from the old modules and the old
    // optimizer cache, with no warning. The lockfile does not move between edits, so covering it
    // costs the daemon nothing in practice.
    resolve(cfg.uiRoot, "package-lock.json"),
    cfg.configFile,
  ];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = resolve(d, e.name);
        if (e.isDirectory()) walk(p);
        else files.push(p);
      }
    };
    walk(dir);
  }
  return files.filter((f) => existsSync(f)).sort();
}

/**
 * The identity a client must match to use a running daemon. Content-hashed, not mtime-hashed: a
 * checkout, a branch switch or a `seed:all` that rewrites a file to the same bytes must not look
 * like a change.
 */
export function fingerprint(cfg: MirrorConfig): string {
  const h = createHash("sha256");
  h.update(
    JSON.stringify({
      protocol: DAEMON_PROTOCOL,
      checkout: cfg.checkout,
      uiRoot: cfg.uiRoot,
      mendixVersion: cfg.mendixVersion,
      mendixInstall: cfg.mendixInstall,
      shotRoot: shotRoot(cfg),
    }),
  );
  for (const f of fingerprintInputs(cfg)) {
    h.update(f.slice(cfg.uiRoot.length).split("\\").join("/"));
    h.update(createHash("sha256").update(readFileSync(f)).digest());
  }
  return h.digest("hex").slice(0, 32);
}

export function readDaemonRecord(cfg: MirrorConfig): DaemonRecord | undefined {
  const file = daemonFile(cfg);
  if (!existsSync(file)) return undefined;
  try {
    const r = JSON.parse(readFileSync(file, "utf8")) as DaemonRecord;
    if (typeof r.port !== "number" || typeof r.token !== "string") return undefined;
    return r;
  } catch {
    return undefined;
  }
}

interface DaemonReply {
  code: number;
  lines: Array<{ stream: "out" | "err"; line: string }>;
}

function post(port: number, token: string, path: string, body: unknown, timeoutMs: number): Promise<{ status: number; json: unknown }> {
  return new Promise((ok, fail) => {
    const payload = Buffer.from(JSON.stringify(body ?? {}), "utf8");
    const req = httpRequest(
      { host: "127.0.0.1", port, path, method: "POST", headers: { "content-type": "application/json", "content-length": payload.length, "x-shot-token": token } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          try {
            ok({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : undefined });
          } catch {
            fail(new Error(`the daemon replied with something that is not JSON: ${text.slice(0, 200)}`));
          }
        });
      },
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`no reply from the daemon within ${Math.round(timeoutMs / 1000)} s`)));
    req.on("error", fail);
    req.end(payload);
  });
}

/** Why this daemon cannot answer, or undefined when it can. */
export async function daemonMismatch(cfg: MirrorConfig, r: DaemonRecord): Promise<string | undefined> {
  if (r.protocol !== DAEMON_PROTOCOL) return `it speaks protocol ${r.protocol}, this shot speaks ${DAEMON_PROTOCOL}`;
  if (r.shotRoot !== shotRoot(cfg)) return `it writes to ${r.shotRoot}, this shot writes to ${shotRoot(cfg)}`;
  if (r.checkout !== cfg.checkout) return `it holds the checkout ${r.checkout}, this shot reads ${cfg.checkout}`;
  const mine = fingerprint(cfg);
  if (r.fingerprint !== mine)
    return "the mirror's own code, its dependencies or its config changed since it started (src/app, theme/, src/config.ts, vite.config.ts, the page registry, src/data/unresolved.ts, src/context.ts, package-lock.json or .claude/mendix-project.json)";
  try {
    const { status, json } = await post(r.port, r.token, "/health", {}, 5_000);
    if (status !== 200) return `its health check answered HTTP ${status}`;
    const h = json as { fingerprint?: string; pid?: number };
    if (h.fingerprint !== mine) return "it is running different code from what its daemon file claims";
  } catch (err) {
    return `it is not answering on 127.0.0.1:${r.port} (${(err as Error).message})`;
  }
  return undefined;
}

/**
 * Runs `argv` on a running daemon. Returns its exit code, or undefined when there is no usable
 * daemon — in which case the caller shoots inline, as before. A daemon that exists but CANNOT be
 * used is an error, not a fallback: `reason` is reported and the shot is refused, so you are never
 * left guessing which session answered.
 */
export async function shootViaDaemon(argv: readonly string[], io: Io, cfg: MirrorConfig): Promise<number | undefined> {
  const record = readDaemonRecord(cfg);
  if (!record) return undefined;
  const why = await daemonMismatch(cfg, record);
  if (why) {
    io.error(`shot: a shot daemon is running (pid ${record.pid}) but cannot be used: ${why}.`);
    io.error("shot: restart it (Ctrl-C in its terminal, then `npm run shot -- --serve`), or pass --no-daemon to shoot inline.");
    return 2;
  }
  try {
    const { status, json } = await post(record.port, record.token, "/shot", { argv: [...argv] }, 10 * 60_000);
    if (status !== 200) {
      io.error(`shot: the daemon answered HTTP ${status}`);
      return 2;
    }
    const reply = json as DaemonReply;
    for (const l of reply.lines) (l.stream === "err" ? io.error : io.log)(l.line);
    return reply.code;
  } catch (err) {
    io.error(`shot: the daemon failed to answer: ${(err as Error).message}`);
    return 2;
  }
}

export interface ServeOptions {
  /** 0 (the default) asks the OS for a free port. */
  port?: number;
  /** Opens the session. Injected so tests can drive the server without Chromium. */
  open: (io: Io) => Promise<MirrorSession>;
  /** Runs one `shot` argv against the open session. */
  run: (argv: readonly string[], io: Io, session: MirrorSession) => Promise<number>;
}

/**
 * Starts the daemon and resolves once it is listening and warm. The returned `stop` closes the
 * session and removes the daemon file; it is also wired to SIGINT/SIGTERM by the CLI.
 */
export async function serve(io: Io, options: ServeOptions): Promise<{ port: number; stop: () => Promise<void> }> {
  const cfg = loadConfig();
  const file = daemonFile(cfg);
  const existing = readDaemonRecord(cfg);
  if (existing && !(await daemonMismatch(cfg, existing))) {
    throw new Error(`a shot daemon is already running for this shots directory (pid ${existing.pid}, port ${existing.port}) — stop it first`);
  }
  const token = createHash("sha256").update(`${process.pid}:${Date.now()}:${Math.random()}`).digest("hex").slice(0, 32);
  const mine = fingerprint(cfg);

  io.log("shot --serve: opening the session (one dev server, one Chromium)…");
  const session = await options.open(io);

  // One shot at a time. The browser could do more, but each request writes a shot SET to disk and
  // reads the gate table and sample data as it goes; serialising keeps a request's log lines
  // together and its files uninterleaved, which is what makes the output identical to an inline run.
  let queue: Promise<unknown> = Promise.resolve();
  const serialise = <T,>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  };

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: unknown): void => {
      const text = JSON.stringify(body);
      res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(text) });
      res.end(text);
    };
    if (req.headers["x-shot-token"] !== token) return send(403, { error: "bad token" });
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      if (req.url === "/health") return send(200, { ok: true, protocol: DAEMON_PROTOCOL, fingerprint: mine, pid: process.pid });
      if (req.url !== "/shot") return send(404, { error: "unknown path" });
      let argv: string[];
      try {
        argv = (JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { argv?: string[] }).argv ?? [];
      } catch {
        return send(400, { error: "body is not JSON" });
      }
      void serialise(async () => {
        const lines: DaemonReply["lines"] = [];
        const captured: Io = { log: (l) => lines.push({ stream: "out", line: l }), error: (l) => lines.push({ stream: "err", line: l }) };
        let code: number;
        try {
          code = await options.run(argv, captured, session);
        } catch (err) {
          lines.push({ stream: "err", line: `shot: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}` });
          code = 1;
        }
        // Echo it in the daemon's own terminal too, so the window you left running is a log.
        io.log(`shot --serve: ${argv.join(" ") || "(no arguments)"} → exit ${code}`);
        send(200, { code, lines } satisfies DaemonReply);
      });
    });
  });

  const port = await new Promise<number>((ok, fail) => {
    server.once("error", fail);
    server.listen(options.port ?? 0, "127.0.0.1", () => {
      const a = server.address();
      ok(typeof a === "object" && a ? a.port : 0);
    });
  });

  const record: DaemonRecord = {
    protocol: DAEMON_PROTOCOL,
    port,
    pid: process.pid,
    token,
    fingerprint: mine,
    startedAt: new Date().toISOString(),
    checkout: cfg.checkout,
    shotRoot: shotRoot(cfg),
  };
  mkdirSync(shotRoot(cfg), { recursive: true });
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped) return;
    stopped = true;
    try {
      if (existsSync(file)) {
        const onDisk = readDaemonRecord(cfg);
        if (onDisk?.pid === process.pid) rmSync(file, { force: true });
      }
    } catch {
      /* the file is advisory; failing to remove it must not stop the close */
    }
    await new Promise<void>((ok) => server.close(() => ok()));
    await session.close();
  };

  io.log(`shot --serve: ready on 127.0.0.1:${port} (pid ${process.pid}); ${rel(cfg, file)}`);
  io.log("shot --serve: `npm run shot -- <page>…` in another terminal now reuses this session. Ctrl-C to stop.");
  return { port, stop };
}

function rel(cfg: MirrorConfig, abs: string): string {
  return abs.startsWith(cfg.uiRoot) ? abs.slice(cfg.uiRoot.length + 1).split("\\").join("/") : abs;
}

/** Removes a daemon file whose process is gone (used by the CLI before reporting "no daemon"). */
export function reapStaleRecord(cfg: MirrorConfig): void {
  const r = readDaemonRecord(cfg);
  if (!r) return;
  try {
    process.kill(r.pid, 0);
  } catch {
    rmSync(daemonFile(cfg), { force: true });
  }
}

/** Exported for the tests: the absolute paths the fingerprint covers. */
export const __fingerprintInputs = fingerprintInputs;

/** Guards against a nonsense MIRROR_SHOTS_DIR before the daemon writes anything. */
export function assertShotsDirUsable(cfg: MirrorConfig): void {
  const dir = shotRoot(cfg);
  if (!isAbsolute(dir)) throw new Error(`${SHOTS_DIR_ENV} must be an absolute path, got "${dir}"`);
  mkdirSync(dir, { recursive: true });
  if (!statSync(dir).isDirectory()) throw new Error(`${dir} is not a directory`);
}
