#!/usr/bin/env node
// Confirm that what visitors who aren't signed in could reach before a change, they still reach.
// Tooling has silently deleted anonymous grants before (an access rule, a page's or a flow's
// allowed roles). Run after any security change, at review.
//
//   node anon-access.mjs [--checkout <dir>] [--base <git ref>] [--to <git ref>] [--json]
//
// --checkout  the MPR v2 checkout (default: the workspace's, from .claude/mendix-project.json)
// --base      what "before" means (default HEAD: the last commit). On a ticket branch with
//             several commits, pass the commit the branch started from.
// --to        compare with a commit instead of the files on disk (committed work, or history).
//
// How: the anonymous module roles are the guest user role's module roles at --base (project
// security). Every model document that differs between --base and the files on disk now is read
// at both, and every place one of those roles is named (an access rule's roles, a page's or a
// flow's allowed roles, the guest user role itself) is listed. A grant at --base that is gone now
// is LOST. Read-only: it reads git and the files, and writes nothing.
//
// It reads the files on disk: on 11.15 and 11.12.6 every write is already there; on 11.12.2 they
// are the last save, so an unsaved change is not seen. Say which in the review.
//
// Exit codes: 0 nothing lost (or the app had no anonymous access at --base); 1 a grant was lost;
// 2 bad usage, not a git checkout, no MPR v2 files, or an error reading them.
// It checks that each place naming an anonymous role still names it (counted per place). It does
// not compare what a surviving access rule grants: a rule whose member rights were narrowed passes.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { decode, clean, containers } from "./lib/bson.mjs";

const { opts } = parseArgs(process.argv.slice(2), ["json"]);
// With --json every error is JSON too: { "error": "..." } and exit 2.
function stop(code, msg) { console.log(opts.json && code === 2 ? JSON.stringify({ error: msg }) : msg); process.exit(code); }
// A crash (a git failure, a unit the reader can't decode) is exit 2, never 1, which means "lost".
for (const ev of ["uncaughtException", "unhandledRejection"]) process.on(ev, (e) => stop(2, `ERROR     ${e && e.message ? e.message : e}`));

function checkoutDir() {
  if (typeof opts.checkout === "string") return resolve(opts.checkout);
  const ws = findWorkspace();
  const p = readProject(ws);
  if (ws) return resolve(ws, p.checkout || "main");
  if (existsSync(join(process.cwd(), "mprcontents"))) return process.cwd();
  return null;
}

const dir = checkoutDir();
if (!dir || !existsSync(join(dir, "mprcontents"))) stop(2, `NO MPRCONTENTS: no MPR v2 checkout at ${dir ?? "(none found)"}. Pass --checkout <dir>.`);
const base = typeof opts.base === "string" ? opts.base : "HEAD";
const to = typeof opts.to === "string" ? opts.to : null;

const git = (args, enc = "utf8") => execFileSync("git", ["-C", dir, ...args], { encoding: enc, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 });
for (const ref of [base, to].filter(Boolean)) {
  try { git(["rev-parse", "--verify", `${ref}^{commit}`]); } catch { stop(2, `NOT A COMMIT: ${ref} in ${dir} (is it a git checkout?)`); }
}

// Paths of model documents that differ between base and the files on disk (or --to).
const changed = git(["diff", "--name-only", "--no-renames", base, ...(to ? [to] : []), "--", "mprcontents"])
  .split(/\r?\n/).map((s) => s.trim()).filter((s) => s.endsWith(".mxunit"));
// git prints paths from the repository root; the checkout may be a subfolder of it.
const top = git(["rev-parse", "--show-toplevel"]).trim();
const toDisk = (p) => join(top, ...p.split("/"));

// Documents at a commit, in one git call (cat-file --batch), decoded once. Missing ones are left out.
function readAt(ref, paths) {
  const m = new Map();
  if (!paths.length) return m;
  const out = execFileSync("git", ["-C", top, "cat-file", "--batch"], {
    input: paths.map((p) => `${ref}:${p}`).join("\n") + "\n", maxBuffer: 1024 * 1024 * 1024,
  });
  let i = 0;
  for (const p of paths) {
    const nl = out.indexOf(10, i);
    const head = out.toString("utf8", i, nl).split(" ");
    i = nl + 1;
    if (head[1] === "missing" || head.length < 3) continue;
    const size = Number(head[2]);
    m.set(p, clean(decode(out.subarray(i, i + size))));
    i += size + 1;
  }
  return m;
}
const atBase = readAt(base, changed);
const atTo = to ? readAt(to, changed) : null;
const nowCache = new Map();
const unitAt = (p) => atBase.get(p) ?? null;
function unitNow(repoPath) {
  if (atTo) return atTo.get(repoPath) ?? null;
  if (nowCache.has(repoPath)) return nowCache.get(repoPath);
  const f = toDisk(repoPath);
  const u = existsSync(f) ? clean(decode(readFileSync(f))) : null;
  nowCache.set(repoPath, u);
  return u;
}

// The anonymous module roles: the guest user role's module roles, when guest access is on.
function findSecurity(read) {
  // Project security is one unit; find it among the changed ones, else scan the base tree for it.
  for (const p of changed) { const u = read(p); if (u && u.$Type === "Security$ProjectSecurity") return { path: p, unit: u }; }
  return null;
}
function anonRoles(sec) {
  if (!sec || !sec.EnableGuestAccess || !sec.GuestUserRole) return { on: false, role: sec?.GuestUserRole || "", modules: [] };
  const ur = (sec.UserRoles || []).find((r) => r.Name === sec.GuestUserRole);
  return { on: true, role: sec.GuestUserRole, modules: ur ? ur.ModuleRoles || [] : [] };
}

let secBase = findSecurity(unitAt)?.unit;
let secNow = findSecurity(unitNow)?.unit;
if (!secBase) {
  // Project security didn't change: find its file on disk and read it at base (the same at both ends).
  let found = null;
  (function walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (found) return;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".mxunit")) {
        const buf = readFileSync(p);
        if (buf.includes("Security$ProjectSecurity") && decode(buf).$Type === "Security$ProjectSecurity") found = p;
      }
    }
  })(join(dir, "mprcontents"));
  if (found) {
    const rel = relative(top, found).split(sep).join("/");
    secBase = readAt(base, [rel]).get(rel) || clean(decode(readFileSync(found)));
  }
  secNow = secBase;
}
const before = anonRoles(secBase);
const after = anonRoles(secNow);
if (!before.on) {
  if (opts.json) stop(0, JSON.stringify({ base, anonymousAccess: false, nowOn: after.on, anonymousRoles: [], guestRole: after.role || null, changedDocuments: changed.length, kept: 0, lost: [], guestLost: [], added: [] }, null, 2));
  stop(0, `NO ANONYMOUS ACCESS at ${base}: guest access was off, so there is nothing to keep.${after.on ? ` It is ON now, with user role ${after.role}; review every grant it holds as new.` : ""}`);
}
const roles = new Set(before.modules);

// Names for units: the unit's own Name, else its module's (domain models, module security).
const names = new Map();
async function labelFor(unit) {
  if (unit.Name) return unit.Name;
  if (!names.size) {
    const parent = await containers(dir);
    const all = new Map();
    (function walk(d) {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".mxunit")) { const u = decode(readFileSync(p)); all.set(u.$ID, { type: u.$Type, name: u.Name }); }
      }
    })(join(dir, "mprcontents"));
    for (const [id, x] of all) {
      let c = parent?.get(id);
      const seen = new Set([id]); // the project unit is its own container
      while (c && all.has(c) && !seen.has(c) && all.get(c).type !== "Projects$ModuleImpl") { seen.add(c); c = parent.get(c); }
      names.set(id, c && all.has(c) ? all.get(c).name : null);
    }
  }
  return names.get(unit.$ID) ? `${names.get(unit.$ID)} (module)` : `unit ${unit.$ID ?? "?"}`;
}

// Every place a role is named, as "where" strings that survive reordering and moves: array items
// are addressed by their Name when they have one (an entity, a user role, a widget), else by
// position-free [], and the path starts at the nearest named item, so a widget moved into a new
// container keeps its address (Widgets[dataView1].ConditionalVisibilitySettings.ModuleRoles[]).
// Counted, so a document with two anonymous access rules on one entity that loses one of them
// reports it. What a surviving rule grants (its member rights) is not compared.
function grants(unit, label) {
  const out = new Map();
  (function walk(v, where) {
    if (Array.isArray(v)) {
      for (const x of v) {
        const named = x && typeof x === "object" && typeof x.Name === "string" && x.Name;
        walk(x, named ? `${where.split(".").pop()}[${x.Name}]` : `${where}[]`);
      }
      return;
    }
    if (v && typeof v === "object") { for (const [k, x] of Object.entries(v)) if (k !== "$ID") walk(x, `${where}.${k}`); return; }
    // Only in a role field (AllowedModuleRoles, ModuleRoles, ...): System.User is both a module role
    // and an entity, and an association's Child or a parameter's type names the entity.
    if (typeof v === "string" && roles.has(v) && /roles?(\[\])*$/i.test(where)) { const k = `${v}  ${label}  ${where.replace(/^\./, "")}`; out.set(k, (out.get(k) || 0) + 1); }
  })(unit, "");
  return out;
}
const kind = (t) => String(t || "").split("$").pop();

const lost = [], added = [];
let kept = 0, docs = 0;
for (const p of changed) {
  const a = unitAt(p);
  if (!a) continue; // new document: nothing to lose
  const n = unitNow(p);
  // Keep ids for labels; clean() dropped $ID, so take it from the raw file name.
  const id = p.split("/").pop().replace(/\.mxunit$/, "");
  a.$ID = id; if (n) n.$ID = id;
  const label = `${kind(a.$Type)} ${await labelFor(n || a)}`;
  const g0 = grants(a, label);
  const g1 = n ? grants(n, label) : new Map();
  if (g0.size || g1.size) docs++;
  for (const [g, c0] of g0) {
    const c1 = g1.get(g) || 0;
    kept += Math.min(c0, c1);
    if (c0 > c1) lost.push(!n ? `${g}  (document deleted)` : c1 ? `${g}  (${c0 - c1} of ${c0})` : g);
  }
  for (const [g, c1] of g1) { const c0 = g0.get(g) || 0; if (c1 > c0) added.push(c0 ? `${g}  (${c1 - c0} more)` : g); }
}
const guestLost = [];
if (!after.on) guestLost.push(`guest access is OFF now (was on, user role ${before.role})`);
else {
  if (after.role !== before.role) guestLost.push(`the guest user role changed from ${before.role} to ${after.role}`);
  for (const m of before.modules) if (!after.modules.includes(m)) guestLost.push(`${m} is no longer held by the guest user role`);
}

if (opts.json) {
  console.log(JSON.stringify({ base, anonymousAccess: true, nowOn: after.on, anonymousRoles: [...roles], guestRole: before.role, changedDocuments: changed.length, kept, lost, guestLost, added }, null, 2));
} else {
  console.log(`ANONYMOUS ROLES at ${base}: ${[...roles].join(", ") || "(none)"} (guest user role ${before.role})`);
  console.log(`CHECKED   ${changed.length} changed document(s) from ${base} to ${to || "the files on disk"}; ${docs} name an anonymous role`);
  for (const g of guestLost) console.log(`LOST      ${g}`);
  for (const g of lost) console.log(`LOST      ${g}`);
  for (const g of added) console.log(`ADDED     ${g}`);
  console.log(lost.length || guestLost.length
    ? `RESULT    ${lost.length + guestLost.length} anonymous grant(s) that existed at ${base} are gone. Restore them, or the change must say why each was removed.`
    : `RESULT    every anonymous grant in the changed documents is still there (${kept} kept)${added.length ? `; ${added.length} added, review each as new` : ""}`);
}
process.exit(lost.length || guestLost.length ? 1 : 0);
