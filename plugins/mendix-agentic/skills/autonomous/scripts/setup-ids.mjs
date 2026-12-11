// The app id and ports setup.mjs gives a workspace's "autonomous" block, chosen so they can't collide (SPB-097 review):
// the app id names the model-service token file (%LOCALAPPDATA%\mendix-agentic\<app>.model-token), so two workspaces
// sharing one would let one app's scripts write into the other's Studio Pro; and the model service, the review page
// and the MCP server each need a port of their own.
// Known workspaces: the folders beside this one (workspaces live side by side, C:\Users\Josh\Mendix\<App>) that hold
// .claude/mendix-project.json. Ids in use: theirs, and every app with a token file on this machine. A workspace
// elsewhere isn't seen (a known limit; the token files still catch an app that has been opened with the service).
//   pickIds({ ws, project, prev, given, localAppData }) -> { ids: { app, modelPort, reviewPort }, refuse: [...], warn: [...] }
// A value given on the command line that collides is refused; a default that would collide moves on to the next free
// id or port; a value kept from an earlier setup is kept, with a warning if it collides.
import fs from "node:fs";
import path from "node:path";
import { readSettings } from "../../../lib/settings.mjs";

export const RESERVED_PORTS = [8080, 8090]; // Mendix's own (workspace-doctor.mjs MENDIX_RESERVED)
const DEFAULT_REVIEW_PORT = 8810;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// [{ ws, name, mcpPort, app, modelPort, reviewPort }] for the workspaces beside ws
export function otherWorkspaces(ws) {
  const parent = path.dirname(path.resolve(ws));
  let names = [];
  try { names = fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
  const out = [];
  for (const n of names) {
    const dir = path.join(parent, n);
    if (same(dir, ws)) continue;
    if (!fs.existsSync(path.join(dir, ".claude", "mendix-project.json"))) continue;
    // through the suite's one reader; a file that doesn't read is no neighbour to avoid
    let p;
    try { p = readSettings(dir); } catch { continue; }
    if (!p || p.error || !p.workspace || !same(p.workspace, dir)) continue;
    out.push({ ws: dir, name: p.name ?? n, mcpPort: p.mcpPort, app: p.autonomous?.app, modelPort: p.autonomous?.modelPort, reviewPort: p.autonomous?.reviewPort });
  }
  return out;
}

// app ids with a model-service token on this machine
export function tokenApps(localAppData = process.env.LOCALAPPDATA) {
  try { return fs.readdirSync(path.join(localAppData ?? "", "mendix-agentic")).filter((n) => n.endsWith(".model-token")).map((n) => n.slice(0, -".model-token".length).toLowerCase()); }
  catch { return []; }
}

export function pickIds({ ws, project, prev = {}, given = {}, localAppData } = {}) {
  const refuse = [], warn = [];
  const others = otherWorkspaces(ws);
  const appOwner = (app) => others.find((o) => typeof o.app === "string" && o.app.toLowerCase() === app.toLowerCase());
  const tokens = new Set(tokenApps(localAppData));
  const portOwners = (port) => others.flatMap((o) => [["mcpPort", o.mcpPort], ["autonomous.modelPort", o.modelPort], ["autonomous.reviewPort", o.reviewPort]]
    .filter(([, p]) => p === port).map(([k]) => `${o.name}'s ${k} (${o.ws})`));

  // the app id
  let app;
  if (given.app !== undefined) {
    app = given.app;
    const o = appOwner(app);
    if (o) refuse.push(`--app ${app} is already ${o.name}'s app (${o.ws}); they would share one model-service token`);
  } else if (prev.app) {
    app = prev.app;
    const o = appOwner(app);
    if (o) warn.push(`autonomous.app ${app} is also ${o.name}'s (${o.ws}); give one of them another with --app`);
  } else {
    const base = slug(project.name ?? path.basename(ws)) || "app";
    app = base;
    for (let i = 2; appOwner(app) || tokens.has(app.toLowerCase()); i++) app = `${base}-${i}`;
    if (app !== base) warn.push(`app id ${base} is taken (another workspace or a model-service token on this machine), so this one is ${app}`);
  }

  // the ports: the model service's, then the review page's, each clear of MCP, each other, Mendix's own and the
  // other workspaces' ports
  const mine = [["mcpPort", project.mcpPort]];
  const clash = (port) => [...mine.filter(([, p]) => p === port).map(([k]) => `this workspace's ${k}`),
    ...(RESERVED_PORTS.includes(port) ? ["a port Mendix reserves"] : []), ...portOwners(port)];
  const pick = (key, givenPort, prevPort, start) => {
    let port;
    if (givenPort !== undefined) {
      port = givenPort;
      const c = clash(port);
      if (c.length) refuse.push(`--${key === "modelPort" ? "model" : "review"}-port ${port} is already ${c.join(", ")}`);
    } else if (prevPort !== undefined) {
      port = prevPort;
      const c = clash(port);
      // this workspace's own ports must differ; a clash with another workspace only warns (it matters when both run)
      if (c.some((x) => x.startsWith("this workspace") || x.startsWith("a port Mendix"))) refuse.push(`autonomous.${key} ${port} is already ${c.join(", ")}; give it another`);
      else if (c.length) warn.push(`autonomous.${key} ${port} is also ${c.join(", ")}`);
    } else {
      port = start;
      while (clash(port).length) port++;
      if (port !== start) warn.push(`autonomous.${key} ${start} is taken (${clash(start).join(", ")}), so it is ${port}`);
    }
    mine.push([`autonomous.${key}`, port]);
    return port;
  };
  const modelPort = pick("modelPort", given.modelPort, prev.modelPort, project.mcpPort + 1000);
  const reviewPort = pick("reviewPort", given.reviewPort, prev.reviewPort, DEFAULT_REVIEW_PORT);
  return { ids: { app, modelPort, reviewPort }, refuse, warn };
}
