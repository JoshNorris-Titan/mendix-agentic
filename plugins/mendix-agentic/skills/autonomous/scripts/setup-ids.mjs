// The app id and ports setup.mjs gives a workspace's "autonomous" block, chosen so they can't collide (SPB-097 review):
// the app id names the model-service token file (%LOCALAPPDATA%\mendix-agentic\<app>.model-token), so two workspaces
// sharing one would let one app's scripts write into the other's Studio Pro; and the model service, the review page
// and the MCP server each need a port of their own.
// In use elsewhere:
//   - the workspaces beside this one (workspaces live side by side, C:\Users\Josh\Mendix\<App>): their settings, read
//     through the suite's one reader; one whose settings don't read is avoided by its text (any id in quotes, any
//     number that could be a port);
//   - every model-service token on this machine: its app name and its port, except this workspace's own app's.
// A workspace elsewhere that has never been opened with the service isn't seen (a known limit).
// This workspace's own app: the "autonomous" block's, or, after `setup.mjs --off`, the one --off left in
// .claude/state/autonomous-app, so switching off and on again keeps the same id and its token.
//   pickIds({ ws, project, prev, given, localAppData }) -> { ids: { app, modelPort, reviewPort }, refuse: [...], warn: [...] }
// Every port, given, kept or default, is a whole number from 1024 to 65535. A given value that collides is refused; a
// default that would collide moves on to the next free one; a kept value is refused when it clashes inside this
// workspace (or is no port) and only noted when it clashes with a neighbour's.
import fs from "node:fs";
import path from "node:path";
import { readSettings } from "../../../lib/settings.mjs";
import { APP_NAME } from "../../../lib/model-token.mjs";

export const RESERVED_PORTS = [8080, 8090]; // Mendix's own (workspace-doctor.mjs MENDIX_RESERVED)
const DEFAULT_REVIEW_PORT = 8810;
export const isPort = (n) => Number.isInteger(n) && n >= 1024 && n <= 65535;
// a port as written: a number, or a string of digits
const asPort = (v) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : null);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
export const offAppFile = (ws) => path.join(ws, ".claude", "state", "autonomous-app");

// [{ ws, name, mcpPort, app, modelPort, reviewPort }] for readable neighbours, [{ ws, name, text, why }] for the rest
export function otherWorkspaces(ws) {
  const parent = path.dirname(path.resolve(ws));
  let names = [];
  try { names = fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
  const out = [];
  for (const n of names) {
    const dir = path.join(parent, n);
    if (same(dir, ws)) continue;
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

export function pickIds({ ws, project, prev = {}, given = {}, localAppData } = {}) {
  const refuse = [], warn = [];
  const others = otherWorkspaces(ws);
  const readable = others.filter((o) => !o.text && o.text !== "");
  const unreadable = others.filter((o) => o.text !== undefined);
  for (const o of unreadable) warn.push(`${o.ws}'s settings don't read (${o.why}); any id or port in its text is avoided`);
  let offApp = null;
  try { offApp = fs.readFileSync(offAppFile(ws), "utf8").trim() || null; } catch {}
  const own = (prev.app || offApp || "").toLowerCase();
  const machine = tokens(localAppData).filter((t) => t.app.toLowerCase() !== own);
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
    if (!APP_NAME.test(app) || app.includes("..")) { refuse.push(`--app ${JSON.stringify(app)} can't name a model-service token: letters, digits, "-", "_", "." and spaces only`); return { ids: {}, refuse, warn }; }
    const u = appUsers(app);
    if (u.length && lc(app) !== own) refuse.push(`--app ${app} is already ${u.join(", ")}; they would share one model-service token`);
  } else if (prev.app) {
    app = prev.app;
    const u = appUsers(app);
    if (u.length) warn.push(`autonomous.app ${app} is also ${u.join(", ")}; give one of them another with --app`);
  } else {
    const base = offApp || slug(project.name ?? path.basename(ws)) || "app";
    app = base;
    for (let i = 2; appUsers(app).length; i++) app = `${base}-${i}`;
    if (app !== base) warn.push(`app id ${base} is taken (${appUsers(base).join(", ")}), so this one is ${app}`);
  }

  // the ports: the model service's, then the review page's, each clear of MCP, each other, Mendix's own (and the
  // project's reservedPorts, as the workspace doctor), the neighbours' and the tokens' ports
  const reserved = [...RESERVED_PORTS, ...(Array.isArray(project.reservedPorts) ? project.reservedPorts.map(asPort).filter(Boolean) : [])];
  const mine = [["mcpPort", asPort(project.mcpPort)]];
  const inText = (text, port) => new RegExp(`(^|[^0-9])${port}([^0-9]|$)`).test(text);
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
  const modelPort = pick("modelPort", given.modelPort, prev.modelPort, mcp + 1000);
  const reviewPort = pick("reviewPort", given.reviewPort, prev.reviewPort, DEFAULT_REVIEW_PORT);
  return { ids: { app, modelPort, reviewPort }, refuse, warn };
}
