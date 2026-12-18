// The app id and ports setup.mjs gives a workspace's "autonomous" block, chosen so they can't collide (SPB-097 review):
// the app id names the model-service token file (%LOCALAPPDATA%\mendix-agentic\<app>.model-token), so two workspaces
// sharing one would let one app's scripts write into the other's Studio Pro; and the model service, the review page
// and the MCP server each need a port of their own.
// In use elsewhere:
//   - the workspaces beside this one (workspaces live side by side, C:\Users\Josh\Mendix\<App>) and the ones listed on
//     this machine (%LOCALAPPDATA%\mendix-agentic\workspaces, SPB-140), wherever they are: their settings, read through
//     the suite's one reader; one whose settings don't read is avoided by its text (any id in quotes, any number that
//     could be a port);
//   - every model-service token on this machine: its app name and its port, except this workspace's own app's.
// A workspace lists itself when setup.mjs switches the mode on and when its review page server starts (serve.mjs). One
// elsewhere that has done neither since SPB-140, nor ever been opened with the service, isn't seen (a known limit).
// This workspace's own app and ports: the "autonomous" block's, or, after `setup.mjs --off`, the ones --off left in
// .claude/state/autonomous-app (with the workspace's full path), so switching off and on again keeps the same id,
// its token and its ports. That file counts only for the workspace it names (a copy made elsewhere takes nothing from
// it) and only with an id that can name a token file. A kept id from the block that can't name one (a Windows device
// name such as CON, or a path) is refused, naming --app as the way out (SPB-214).
//   pickIds({ ws, project, prev, given, localAppData, tick }) -> { ids: { app, modelPort, reviewPort }, refuse: [...], warn: [...] }
// Every port, given, kept or default, is a whole number from 1024 to 65535. A given value that collides is refused; a
// default that would collide moves on to the next free one; a kept value is refused when it clashes inside this
// workspace (or is no port) and only noted when it clashes with a neighbour's.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readSettings } from "../../../lib/settings.mjs";
import { isAppName, RESERVED_NAME, isFullPath } from "../../../lib/model-token.mjs";

export const RESERVED_PORTS = [8080, 8090]; // Mendix's own (workspace-doctor.mjs MENDIX_RESERVED)
const DEFAULT_REVIEW_PORT = 8810;
export const isPort = (n) => Number.isInteger(n) && n >= 1024 && n <= 65535;
// a port as written: a number, or a string of digits
const asPort = (v) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : null);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
export const offFile = (ws) => path.join(ws, ".claude", "state", "autonomous-app");
// what --off keeps: { workspace, app, modelPort, reviewPort }
export function writeOff(ws, auto) {
  fs.mkdirSync(path.dirname(offFile(ws)), { recursive: true });
  fs.writeFileSync(offFile(ws), JSON.stringify({ workspace: path.resolve(ws), app: auto.app, modelPort: auto.modelPort, reviewPort: auto.reviewPort }, null, 2) + "\n");
}
// --off's record for this workspace, or null (with a note when there is one that doesn't count)
function readOff(ws, warn) {
  let rec;
  try { rec = JSON.parse(fs.readFileSync(offFile(ws), "utf8").replace(/^\uFEFF/, "")); } catch (e) {
    if (e.code !== "ENOENT") warn.push(`.claude/state/autonomous-app doesn't read (${String(e.message).split("\n")[0]}); nothing is kept from it`);
    return null;
  }
  if (!rec || typeof rec !== "object" || typeof rec.workspace !== "string" || !same(rec.workspace, ws)) {
    warn.push(`.claude/state/autonomous-app was written for ${rec?.workspace ?? "another workspace"}, not this one (a copy?); its id and ports are not this workspace's`);
    return null;
  }
  if (!isAppName(rec.app)) {
    warn.push(`.claude/state/autonomous-app's app ${JSON.stringify(rec.app)} can't name a model-service token; it is ignored`);
    return null;
  }
  return { app: rec.app, modelPort: rec.modelPort, reviewPort: rec.reviewPort };
}

// The machine's list of workspaces: one small file each, holding only the folder's path. The ports are read from the
// workspace's own settings every time, so the list can't go stale when one changes; a folder that is gone is skipped
// when read, and its entry removed by the next setup (pruneWorkspaces).
const listDir = (localAppData) => path.join(localAppData, "mendix-agentic", "workspaces");
// A folder by its real path: a junction, an 8.3 short name or a \\?\ spelling resolved (the path as given when it can't be).
const realDir = (p) => { const full = path.resolve(p); try { return fs.realpathSync.native(full); } catch { return full; } };
// What makes two spellings one folder: its volume and file id when it can be read (that also covers \\localhost\c$\...),
// else its real path, lower case.
export function folderKey(p) {
  try {
    const st = fs.statSync(p, { bigint: true });
    if (st.ino) return `id:${st.dev}:${st.ino}`;
  } catch {}
  return `path:${realDir(p).toLowerCase()}`;
}
// Adds this workspace to the list (again is harmless). Returns null, or why it couldn't: never a reason to stop.
export function listWorkspace(ws, localAppData = process.env.LOCALAPPDATA) {
  if (!isFullPath(localAppData)) return "LOCALAPPDATA isn't set to a full path";
  const full = realDir(ws);
  const file = path.join(listDir(localAppData), `${crypto.createHash("sha256").update(full.toLowerCase()).digest("hex").slice(0, 16)}.json`);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ workspace: full }) + "\n");
    return null;
  } catch (e) { return e.message; }
}
// Setups on one machine take turns (SPB-140 review): each picks its ids, writes its settings and lists itself while it
// holds this lock, so two at once can't both take the free review port. A lock older than staleMs is a setup that died.
// Returns { release, refresh, why }: why is set when it ran without the lock (no LOCALAPPDATA, a folder it can't write, a
// wait past waitMs), which is never a reason to stop. refresh() sets the lock's time to now while it is still this
// setup's own (a no-op otherwise): setup.mjs calls it between its long steps (each workspace it reads, each list entry
// it prunes; a share that doesn't answer takes seconds each), so a lock over staleMs old is almost always a setup that
// died. The exception: one step that alone takes over staleMs (a single folder on a share that hangs that long), after
// which another setup can take a live setup's lock over.
// The lock holds a token of its own (pid and a random part). The lock is only ever removed while holding a second,
// short-lived lock, setup.lock.break, and only after reading it again under that lock: by its owner (release(), when
// the token is still its own) or by a waiter taking over a stale one (the same token it judged stale). So two setups
// can't both take over one stale lock, and an owner that was taken over can't remove the new owner's lock. Creating the
// lock needs no break lock: it only ever succeeds when there is none. Known limit: a setup killed in the millisecond it
// holds the break lock leaves it, and the next one takes it over after 10 s.
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const readText = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };
// runs fn holding setup.lock.break; false when it couldn't get it within waitMs
function underBreakLock(file, fn, waitMs = 5000) {
  const brk = `${file}.break`;
  const until = Date.now() + waitMs;
  for (;;) {
    try { fs.writeFileSync(brk, `${process.pid}\n`, { flag: "wx" }); break; } catch (e) { if (e.code !== "EEXIST") return false; }
    try { if (Date.now() - fs.statSync(brk).mtimeMs > 10000) fs.rmSync(brk, { force: true }); } catch {}
    if (Date.now() > until) return false;
    pause(5 + Math.floor(Math.random() * 20));
  }
  try { fn(); } finally { try { fs.rmSync(brk, { force: true }); } catch {} }
  return true;
}
export function lockMachine(localAppData = process.env.LOCALAPPDATA, { waitMs = 30000, staleMs = 60000 } = {}) {
  const none = (why) => ({ release() {}, refresh() {}, why });
  if (!isFullPath(localAppData)) return none("LOCALAPPDATA isn't set to a full path");
  const file = path.join(listDir(localAppData), "setup.lock");
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); } catch (e) { return none(e.message); }
  const token = `${process.pid} ${crypto.randomBytes(8).toString("hex")}\n`;
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      fs.writeFileSync(file, token, { flag: "wx" });
      let held = true;
      const release = () => {
        if (!held) return;
        held = false;
        // only its own lock: one taken over as stale belongs to someone else now
        const mine = () => { if (readText(file) === token) fs.rmSync(file, { force: true }); };
        try { if (!underBreakLock(file, mine)) mine(); } catch {}
      };
      // only its own lock, and only while held: one taken over as stale belongs to someone else now
      const refresh = () => {
        if (!held) return;
        try { if (readText(file) === token) { const now = new Date(); fs.utimesSync(file, now, now); } } catch {}
      };
      return { release, refresh, why: null };
    } catch (e) {
      // on Windows, creating the lock while another setup deletes it fails with EPERM (or EBUSY, EACCES) for a moment:
      // that is a turn being handed over, so it is tried again within the wait, not given up on at once
      if (["EPERM", "EBUSY", "EACCES"].includes(e.code)) {
        if (Date.now() > until) return none(`couldn't create ${file} within ${Math.round(waitMs / 1000)} s (${e.code}: ${e.message})`);
        pause(10 + Math.floor(Math.random() * 40));
        continue;
      }
      if (e.code !== "EEXIST") return none(e.message);
    }
    let st = null;
    try { st = fs.statSync(file); } catch { continue; }
    if (Date.now() - st.mtimeMs > staleMs) {
      const judged = readText(file);
      underBreakLock(file, () => {
        // still the very lock judged stale: nobody released it or took it over meanwhile
        try { const now = fs.statSync(file); if (readText(file) === judged && now.mtimeMs === st.mtimeMs) fs.rmSync(file, { force: true }); } catch {}
      });
      continue;
    }
    if (Date.now() > until) return none(`another setup has held ${file} for over ${Math.round(waitMs / 1000)} s`);
    pause(25 + Math.floor(Math.random() * 75));
  }
}
export function listedWorkspaces(localAppData = process.env.LOCALAPPDATA) {
  if (!isFullPath(localAppData)) return [];
  let names = [];
  try { names = fs.readdirSync(listDir(localAppData)).filter((n) => n.endsWith(".json")); } catch { return []; }
  return names.flatMap((n) => {
    try {
      const dir = JSON.parse(fs.readFileSync(path.join(listDir(localAppData), n), "utf8").replace(/^\uFEFF/, "")).workspace;
      return isFullPath(dir) ? [path.resolve(dir)] : [];
    } catch { return []; }
  });
}

// Removes the list's entries for folders that are gone (SPB-196). setup.mjs calls it only while it holds the setup
// lock; the workspace doctor never does (it stays read-only). An entry goes only when its folder is plainly not there
// (ENOENT) while the root it sits on (the drive, or the \\server\share) is: a drive that isn't plugged in, a share that
// is offline or a folder that can't be read (no access) leaves the entry alone, as does one that doesn't read or
// doesn't hold a full path. The entry and its folder are checked again just before it is removed, so one rewritten
// meanwhile, or whose folder is back, stays.
// Returns the folders whose entries it removed.
// tick() is called before each entry (setup.mjs keeps its lock fresh with it).
export function pruneWorkspaces(localAppData = process.env.LOCALAPPDATA, { tick = () => {} } = {}) {
  if (!isFullPath(localAppData)) return [];
  const dir = listDir(localAppData);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")); } catch { return []; }
  const gone = (p) => { try { fs.statSync(p); return false; } catch (e) { return e.code === "ENOENT"; } };
  const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
  const removed = [];
  for (const n of names) {
    tick();
    const file = path.join(dir, n);
    const text = readText(file);
    let ws;
    try { ws = JSON.parse(String(text).replace(/^\uFEFF/, "")).workspace; } catch { continue; }
    if (!isFullPath(ws)) continue;
    const full = path.resolve(ws);
    const root = path.parse(full).root;
    if (!root || full === root || !isDir(root) || !gone(full)) continue;
    // read again just before removing: rewritten meanwhile, or the folder back (a re-listing writes the same text), stays
    try { if (readText(file) === text && gone(full)) { fs.rmSync(file, { force: true }); removed.push(full); } } catch {}
  }
  return removed;
}

// The other workspaces this machine knows: those beside this one, then the listed ones.
// [{ ws, name, mcpPort, app, modelPort, reviewPort }] for readable ones, [{ ws, name, text, why }] for the rest
// tick() is called before each folder it reads (setup.mjs keeps its lock fresh with it).
export function otherWorkspaces(ws, localAppData = process.env.LOCALAPPDATA, { tick = () => {} } = {}) {
  const parent = path.dirname(path.resolve(ws));
  let beside = [];
  try { beside = fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(parent, e.name)); } catch {}
  const out = [];
  // one folder under several spellings (a junction, a short name, \\?\ or a share) is one workspace, and never this one
  const seen = new Set([folderKey(ws)]);
  for (const dir of [...beside, ...listedWorkspaces(localAppData)]) {
    tick();
    const key = folderKey(dir);
    if (seen.has(key)) continue;
    seen.add(key);
    const n = path.basename(dir);
    const file = path.join(dir, ".claude", "mendix-project.json");
    if (!fs.existsSync(file)) continue;
    let p, why;
    try { p = readSettings(dir); } catch (e) { why = e.message; }
    if (p && !p.error && p.workspace && same(p.workspace, dir)) {
      out.push({ ws: dir, name: p.name ?? n, mcpPort: asPort(p.mcpPort), app: p.autonomous?.app, modelPort: asPort(p.autonomous?.modelPort), reviewPort: asPort(p.autonomous?.reviewPort) });
      continue;
    }
    let text = "";
    try { text = fs.readFileSync(file, "utf8"); } catch {}
    out.push({ ws: dir, name: n, text, why: why || p?.error || "its settings don't read" });
  }
  return out;
}

// [{ app, port }] for every model-service token on this machine (port null when the file doesn't read)
export function tokens(localAppData = process.env.LOCALAPPDATA) {
  const dir = path.join(localAppData ?? "", "mendix-agentic");
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".model-token")); } catch { return []; }
  return names.map((n) => {
    let port = null;
    try { port = asPort(fs.readFileSync(path.join(dir, n), "utf8").replace(/^\uFEFF/, "").trim().split(/\s+/)[0]); } catch {}
    return { app: n.slice(0, -".model-token".length), port };
  });
}

// The doctor's check: every known workspace whose review port is one of this one's ports, or that uses this one's
// review port. Only clashes with a review port in them: two workspaces' review pages are what can be up at once.
// [{ key, port, with }], nothing when there is none.
export function reviewPortClashes(project, others) {
  const auto = project.autonomous ?? {};
  const mine = [["mcpPort", asPort(project.mcpPort)], ["autonomous.modelPort", asPort(auto.modelPort)], ["autonomous.reviewPort", asPort(auto.reviewPort)]].filter(([, p]) => p);
  const review = asPort(auto.reviewPort);
  return others.flatMap((o) => {
    if (o.text !== undefined) return review && inText(o.text, review) ? [{ key: "autonomous.reviewPort", port: review, with: `in the text of ${o.ws}'s settings, which don't read` }] : [];
    return mine.flatMap(([key, port]) => [["mcpPort", o.mcpPort], ["autonomous.modelPort", o.modelPort], ["autonomous.reviewPort", o.reviewPort]]
      .filter(([k, p]) => p === port && [key, k].includes("autonomous.reviewPort"))
      .map(([k]) => ({ key, port, with: `${o.name}'s ${k} (${o.ws})` })));
  });
}

const inText = (text, port) => new RegExp(`(^|[^0-9])${port}([^0-9]|$)`).test(text);

export function pickIds({ ws, project, prev = {}, given = {}, localAppData, tick } = {}) {
  const refuse = [], warn = [];
  const others = otherWorkspaces(ws, localAppData, { tick });
  const readable = others.filter((o) => !o.text && o.text !== "");
  const unreadable = others.filter((o) => o.text !== undefined);
  for (const o of unreadable) warn.push(`${o.ws}'s settings don't read (${o.why}); any id or port in its text is avoided`);
  // kept values: the block's, else --off's for this very workspace
  const kept = prev && Object.keys(prev).length ? prev : (readOff(ws, warn) ?? {});
  // a kept app that isn't a string (7, true, {}) names no token of this workspace; it is refused below (SPB-214)
  const own = typeof kept.app === "string" ? kept.app.toLowerCase() : "";
  const allTokens = tokens(localAppData);
  const ownToken = allTokens.find((t) => t.app.toLowerCase() === own && own);
  const machine = allTokens.filter((t) => t.app.toLowerCase() !== own);
  const lc = (s) => String(s).toLowerCase();
  // every string in a text that follows a colon (a value, not a key), lower case
  const quotedValues = (text) => new Set([...String(text).matchAll(/:\s*"([^"\\]*)"/g)].map((m) => lc(m[1])));
  const appUsers = (app) => [
    ...readable.filter((o) => typeof o.app === "string" && lc(o.app) === lc(app)).map((o) => `${o.name}'s app (${o.ws})`),
    // a quoted value (after a colon), not a key: "app": "x" names x, not app
    ...unreadable.filter((o) => quotedValues(o.text).has(lc(app))).map((o) => `in ${o.ws}'s settings text`),
    ...machine.filter((t) => lc(t.app) === lc(app)).map(() => "the app of a model-service token on this machine"),
  ];

  // the app id
  let app;
  if (given.app !== undefined) {
    app = given.app;
    // it names the token file: one plain file-name part (lib/model-token.mjs), never a path
    if (!isAppName(app)) { refuse.push(`--app ${JSON.stringify(app)} can't name a model-service token: letters, digits, "-", "_", "." and spaces only, and not a Windows device name such as CON, NUL or COM1`); return { ids: {}, refuse, warn }; }
    const u = appUsers(app);
    // this workspace's own token is excluded from appUsers already (machine); a neighbour with the same id never is
    if (u.length) refuse.push(`--app ${app} is already ${u.join(", ")}; they would share one model-service token`);
  } else if (kept.app !== undefined && kept.app !== null && kept.app !== "") {
    app = kept.app;
    // a kept id is checked as --app is (SPB-214): one that can't name a token (a Windows device name such as CON, or a
    // path) is refused, with nothing written, rather than kept for the launchers and the token reader to refuse later
    if (!isAppName(app)) { refuse.push(`autonomous.app ${JSON.stringify(app) ?? String(app)} in .claude/mendix-project.json can't name a model-service token: letters, digits, "-", "_", "." and spaces only, and not a Windows device name such as CON, NUL or COM1; run setup again with --app <id> to give it another`); return { ids: {}, refuse, warn }; }
    const u = appUsers(app);
    if (u.length) warn.push(`autonomous.app ${app} is also ${u.join(", ")}; give one of them another with --app`);
  } else {
    let base = slug(project.name ?? path.basename(ws)) || "app";
    // a project named "Con" or "Nul" would slug to a Windows device name, which can't name a file (SPB-122)
    if (RESERVED_NAME.test(base)) base = `${base}-app`;
    app = base;
    for (let i = 2; appUsers(app).length; i++) app = `${base}-${i}`;
    if (app !== base) warn.push(`app id ${base} is taken (${appUsers(base).join(", ")}), so this one is ${app}`);
  }

  // the ports: the model service's, then the review page's, each clear of MCP, each other, Mendix's own (and the
  // project's reservedPorts, as the workspace doctor), the neighbours' and the tokens' ports
  const reserved = [...RESERVED_PORTS, ...(Array.isArray(project.reservedPorts) ? project.reservedPorts.map(asPort).filter(Boolean) : [])];
  const mine = [["mcpPort", asPort(project.mcpPort)]];
  const clash = (port) => [
    ...mine.filter(([, p]) => p === port).map(([k]) => `this workspace's ${k}`),
    ...(reserved.includes(port) ? ["a reserved port"] : []),
    ...readable.flatMap((o) => [["mcpPort", o.mcpPort], ["autonomous.modelPort", o.modelPort], ["autonomous.reviewPort", o.reviewPort]]
      .filter(([, p]) => p === port).map(([k]) => `${o.name}'s ${k} (${o.ws})`)),
    ...unreadable.filter((o) => inText(o.text, port)).map((o) => `in ${o.ws}'s settings text`),
    ...machine.filter((t) => t.port === port).map((t) => `the port of ${t.app}'s model-service token`),
  ];
  const inside = (c) => c.some((x) => x.startsWith("this workspace") || x === "a reserved port");
  const flag = (key) => `--${key === "modelPort" ? "model" : "review"}-port`;
  const pick = (key, givenPort, prevPort, start) => {
    let port;
    if (givenPort !== undefined) {
      port = asPort(givenPort);
      if (!isPort(port)) { refuse.push(`${flag(key)} ${JSON.stringify(givenPort)} isn't a port (a whole number from 1024 to 65535)`); return null; }
      const c = clash(port);
      if (c.length) refuse.push(`${flag(key)} ${port} is already ${c.join(", ")}`);
    } else if (prevPort !== undefined) {
      port = asPort(prevPort);
      if (!isPort(port)) { refuse.push(`autonomous.${key} ${JSON.stringify(prevPort)} isn't a port (a whole number from 1024 to 65535); give ${flag(key)}`); return null; }
      const c = clash(port);
      // this workspace's own ports must differ; a clash with a neighbour only notes (it matters when both run)
      if (inside(c)) refuse.push(`autonomous.${key} ${port} is already ${c.join(", ")}; give it another with ${flag(key)}`);
      else if (c.length) warn.push(`autonomous.${key} ${port} is also ${c.join(", ")}`);
    } else {
      port = start;
      while (isPort(port) && clash(port).length) port++;
      if (!isPort(port)) { refuse.push(`no free port for autonomous.${key} from ${start} up to 65535; give ${flag(key)}`); return null; }
      if (port !== start) warn.push(`autonomous.${key} ${start} is taken (${clash(start).join(", ")}), so it is ${port}`);
    }
    mine.push([`autonomous.${key}`, port]);
    return port;
  };
  const mcp = asPort(project.mcpPort);
  const modelPort = pick("modelPort", given.modelPort, kept.modelPort, mcp + 1000);
  const reviewPort = pick("reviewPort", given.reviewPort, kept.reviewPort, DEFAULT_REVIEW_PORT);
  // this app's own token (its last launch) on another port: a running model service may still be there
  if (ownToken?.port && modelPort && ownToken.port !== modelPort && lc(app) === own) warn.push(`${app}'s model-service token is for port ${ownToken.port}, not ${modelPort}: reopen Studio Pro through the suite so the service moves`);
  return { ids: { app, modelPort, reviewPort }, refuse, warn };
}
