// anon-access.mjs (studio-pro-box SPB-103, r6): after a security change, every anonymous grant that existed at the
// last commit must still be there. Each test builds a tiny MPR v2 checkout (BSON .mxunit files, no .mpr) in a git repo
// under the OS temp folder, changes it, runs the check, and removes the folder.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "scripts", "anon-access.mjs");
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

// Minimal BSON writer for the shapes Mendix uses: strings, booleans, objects, and arrays that start with a
// storage marker (an int32), which the reader drops.
function bson(obj, isArray = false) {
  const parts = [];
  const entries = isArray ? [[0, 2], ...obj.map((v, i) => [i + 1, v])] : Object.entries(obj);
  for (const [k, v] of entries) {
    const key = Buffer.from(String(k) + "\0");
    if (typeof v === "string") {
      const s = Buffer.from(v + "\0");
      const len = Buffer.alloc(4); len.writeInt32LE(s.length);
      parts.push(Buffer.from([2]), key, len, s);
    } else if (typeof v === "boolean") parts.push(Buffer.from([8]), key, Buffer.from([v ? 1 : 0]));
    else if (typeof v === "number") { const n = Buffer.alloc(4); n.writeInt32LE(v); parts.push(Buffer.from([16]), key, n); }
    else if (Array.isArray(v)) parts.push(Buffer.from([4]), key, bson(v, true));
    else parts.push(Buffer.from([3]), key, bson(v));
  }
  const body = Buffer.concat([...parts, Buffer.from([0])]);
  const len = Buffer.alloc(4); len.writeInt32LE(body.length + 4);
  return Buffer.concat([len, body]);
}

const security = (guest = true, anonModules = ["Main.Anonymous"]) => ({
  $Type: "Security$ProjectSecurity", EnableGuestAccess: guest, GuestUserRole: guest ? "Anonymous" : "",
  UserRoles: [
    { $Type: "Security$UserRole", Name: "User", ModuleRoles: ["System.User", "Main.User"] },
    { $Type: "Security$UserRole", Name: "Anonymous", ModuleRoles: anonModules },
  ],
});
const page = (roles) => ({ $Type: "Forms$Page", Name: "Approval_View", AllowedModuleRoles: roles });
const flow = (roles) => ({ $Type: "Microflows$Microflow", Name: "DS_Project_ByToken", AllowedModuleRoles: roles });
const domain = (rules) => ({
  $Type: "DomainModels$DomainModel",
  Entities: [{ $Type: "DomainModels$Entity", Name: "Project", AccessRules: rules.map((r) => ({ $Type: "DomainModels$AccessRule", AllowedModuleRoles: r })) }],
});

const FILES = { security: "aa/11/sec.mxunit", page: "bb/22/page.mxunit", flow: "cc/33/flow.mxunit", domain: "dd/44/dm.mxunit" };
function write(dir, which, unit) {
  const f = path.join(dir, "mprcontents", ...FILES[which].split("/"));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, bson(unit));
}
function checkout({ guest = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-anon-"));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "Test");
  write(dir, "security", security(guest));
  write(dir, "page", page(["Main.User", "Main.Anonymous"]));
  write(dir, "flow", flow(["Main.Anonymous"]));
  write(dir, "domain", domain([["Main.User"], ["Main.Anonymous"]]));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  return dir;
}
const run = (dir, ...a) => spawnSync(process.execPath, [SCRIPT, "--checkout", dir, ...a], { encoding: "utf8" });

test("nothing changed: nothing lost", () => {
  const dir = checkout();
  try {
    const r = run(dir);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /ANONYMOUS ROLES at HEAD: Main\.Anonymous/);
    assert.match(r.stdout, /CHECKED   0 changed document\(s\) from HEAD to the files on disk/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a change that keeps every grant passes, even when the rules are reordered", () => {
  const dir = checkout();
  try {
    write(dir, "page", page(["Main.Anonymous", "Main.User", "Main.Admin"]));
    write(dir, "domain", domain([["Main.Anonymous"], ["Main.User"], ["Main.Admin"]]));
    const r = run(dir);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /still there \(2 kept\)/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a page and an access rule that lost the anonymous role are reported", () => {
  const dir = checkout();
  try {
    write(dir, "page", page(["Main.User"]));
    write(dir, "domain", domain([["Main.User"]]));
    const r = run(dir, "--json");
    assert.equal(r.status, 1, r.stdout);
    const out = JSON.parse(r.stdout);
    assert.equal(out.lost.length, 2);
    assert.ok(out.lost.some((g) => /Page Approval_View\s+AllowedModuleRoles/.test(g)), out.lost.join("\n"));
    assert.ok(out.lost.some((g) => /Entities\[Project\]\.AccessRules\[\]\.AllowedModuleRoles/.test(g)), out.lost.join("\n"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a deleted document that held a grant is reported", () => {
  const dir = checkout();
  try {
    fs.rmSync(path.join(dir, "mprcontents", "cc"), { recursive: true });
    const r = run(dir);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /LOST      Main\.Anonymous  Microflow DS_Project_ByToken .*document deleted/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("guest access turned off, or a module role taken from the guest user role, is reported", () => {
  const dir = checkout();
  try {
    write(dir, "security", security(true, []));
    let r = run(dir);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /Main\.Anonymous is no longer held by the guest user role/);
    write(dir, "security", security(false));
    r = run(dir);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /guest access is OFF now/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("an app with no anonymous access at the base has nothing to keep", () => {
  const dir = checkout({ guest: false });
  try {
    write(dir, "page", page(["Main.User"]));
    const r = run(dir);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /NO ANONYMOUS ACCESS at HEAD/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("--base compares with an older commit", () => {
  const dir = checkout();
  try {
    write(dir, "flow", flow(["Main.User"]));
    git(dir, "commit", "-q", "-am", "drop the grant");
    assert.equal(run(dir).status, 0);
    const r = run(dir, "--base", "HEAD~1");
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /LOST      Main\.Anonymous  Microflow DS_Project_ByToken/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("--to compares two commits, ignoring the files on disk", () => {
  const dir = checkout();
  try {
    write(dir, "page", page(["Main.User"]));
    git(dir, "commit", "-q", "-am", "drop the page grant");
    write(dir, "page", page(["Main.User", "Main.Anonymous"])); // put back on disk only
    assert.equal(run(dir, "--base", "HEAD~1").status, 0);
    const r = run(dir, "--base", "HEAD~1", "--to", "HEAD");
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /LOST      Main\.Anonymous  Page Approval_View/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a widget moved into a new container keeps its grant; one whose grant is dropped is LOST", () => {
  const dir = checkout();
  const widget = (roles) => ({ $Type: "Forms$DataView", Name: "dataView1", ConditionalVisibilitySettings: { $Type: "Forms$ConditionalVisibilitySettings", ModuleRoles: roles } });
  const pageWith = (wrapper, roles) => ({ $Type: "Forms$Page", Name: "Approval_View", AllowedModuleRoles: ["Main.Anonymous"],
    Widgets: [{ $Type: "Forms$DivContainer", Name: wrapper, Widgets: [widget(roles)] }] });
  try {
    write(dir, "page", pageWith("layoutGrid1", ["Main.Anonymous"]));
    git(dir, "commit", "-q", "-am", "widget");
    write(dir, "page", pageWith("cntUploadPage", ["Main.Anonymous"]));
    assert.equal(run(dir).status, 0, run(dir).stdout);
    write(dir, "page", pageWith("cntUploadPage", ["Main.User"]));
    const r = run(dir);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /LOST      Main\.Anonymous  Page Approval_View  Widgets\[dataView1\]\.ConditionalVisibilitySettings\.ModuleRoles\[\]/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("two anonymous rules on one entity, one dropped: reported as 1 of 2", () => {
  const dir = checkout();
  try {
    write(dir, "domain", domain([["Main.User"], ["Main.Anonymous"], ["Main.Anonymous"]]));
    git(dir, "commit", "-q", "-am", "two anonymous rules");
    write(dir, "domain", domain([["Main.User"], ["Main.Anonymous"]]));
    const r = run(dir);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /LOST      Main\.Anonymous  DomainModel .*AccessRules\[\]\.AllowedModuleRoles\[\]  \(1 of 2\)/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("--json with no anonymous access prints JSON; a bad ref is exit 2", () => {
  const dir = checkout({ guest: false });
  try {
    const r = run(dir, "--json");
    assert.equal(r.status, 0, r.stdout);
    assert.equal(JSON.parse(r.stdout).anonymousAccess, false);
    const bad = run(dir, "--json", "--base", "nope");
    assert.equal(bad.status, 2);
    assert.match(JSON.parse(bad.stdout).error, /NOT A COMMIT/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("an entity reference with a role's name (System.User) is not a grant", () => {
  const dir = checkout();
  try {
    write(dir, "security", { ...security(true, ["Main.Anonymous", "System.User"]) });
    write(dir, "domain", { ...domain([["Main.Anonymous"]]), CrossAssociations: [{ $Type: "DomainModels$CrossAssociation", Name: "Helper_User", Child: "System.User" }] });
    git(dir, "commit", "-q", "-am", "association to System.User");
    write(dir, "domain", domain([["Main.Anonymous"]]));
    const r = run(dir);
    assert.equal(r.status, 0, r.stdout);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
