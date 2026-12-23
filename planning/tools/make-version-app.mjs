// SPB-255: makes the test app for one or more Studio Pro versions from the base app (apps.json "throwaway-base", saved
// in 11.12.2, the oldest version supported: a Studio Pro can't open an app a newer one saved).
//   node planning/tools/make-version-app.mjs <version> [<version> ...]     each needs its Studio Pro installed
// For each: clones the base's last commit to ~/Mendix/throwaway-<version>, converts it with that version's own
// `mx convert --in-place`, runs its `mx check` (0 errors or it stops), commits, gives it a bare remote of its own beside
// it (refs/notes/mx_metadata too, or Studio Pro's fetch fails: SPB-072), and adds "throwaway-<version>" to apps.json.
// Then open it with open-app.ps1 -App throwaway-<version>. An app that's already there is refused, never replaced.
// Ports are fixed by the version's place in VERSIONS (MCP 7820 up, model service 8820 up): add new versions at the end.
// The Windows user is made the owner of both folders: an elevated session's new folders belong to Administrators, and
// Studio Pro then stops with "repository path ... is not owned by current user" (seen on 11.12.2, 2026-12-22).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { APPS_JSON, homeDir, loadApps } from "./apps.mjs";

export const VERSIONS = ["11.12.2", "11.12.3", "11.12.4", "11.12.5", "11.12.6", "11.12.7", "11.12.8", "11.12.9", "11.13.0", "11.14.0", "11.15.0", "11.16.0", "11.16.1", "11.17.0", "11.17.1", "11.18.0"];
export function entryFor(version, host) {
  const i = VERSIONS.indexOf(version);
  if (i < 0) throw new Error(`${version} isn't in VERSIONS (${VERSIONS.join(", ")}); add it at the end`);
  return { mpr: `~/Mendix/throwaway-${version}/Throwaway.mpr`, port: 7820 + i, args: ["--enable-automation-mode"], version,
    studioPro: `C:/Program Files/Mendix/${version}/modeler/studiopro.exe`, modelPort: 8820 + i, hosts: [host] };
}
const run = (exe, args, opts = {}) => execFileSync(exe, args, { encoding: "utf8", timeout: 300000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], ...opts });

export function makeApp(version) {
  const cfg = loadApps(), base = path.dirname(cfg.apps["throwaway-base"].mpr);
  entryFor(version, ""); // refuses an unknown version before anything is written
  const mx = `C:/Program Files/Mendix/${version}/modeler/mx.exe`;
  if (!fs.existsSync(mx)) throw new Error(`Studio Pro ${version} isn't installed (${mx})`);
  const dir = path.join(homeDir(), "Mendix", `throwaway-${version}`), remote = `${dir}-remote.git`;
  for (const d of [dir, remote]) if (fs.existsSync(d)) throw new Error(`${d} is already there; look at it, and remove it yourself if it's to be made again`);
  const git = (...a) => run("git", ["-C", dir, ...a]);
  run("git", ["clone", "-q", "--no-hardlinks", "-c", "core.autocrlf=false", "-c", "core.longpaths=true", base, dir]);
  const mpr = path.join(dir, "Throwaway.mpr");
  if (version !== cfg.apps["throwaway-base"].version) run(mx, ["convert", "--in-place", dir]);
  const check = run(mx, ["check", mpr]);
  if (!/The app contains: 0 errors/.test(check)) throw new Error(`mx check: ${check.trim().split(/\r?\n/).slice(-15).join("\n")}`);
  if (run(mx, ["show-version", mpr]).trim() !== version) throw new Error(`the app isn't on ${version} after the conversion`);
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", `Test app for Studio Pro ${version} (SPB-255)`);
  git("notes", "--ref=mx_metadata", "add", "-f", "-m", JSON.stringify({ BranchName: "", ModelerVersion: version, ModelChanges: [], RelatedStories: [], SolutionVersion: "", MPRFormatVersion: "Version2", HasModelerVersion: true }), "HEAD");
  run("git", ["init", "-q", "--bare", "-b", "main", remote]);
  git("remote", "set-url", "origin", remote);
  git("push", "-q", "-u", "origin", "main", "refs/notes/mx_metadata");
  const owner = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  for (const d of [dir, remote]) run("icacls", [d, "/setowner", owner, "/T", "/Q"]);
  return `${version}: made, 0 errors, ${dir}`;
}

// all the new entries in one write, so several versions made at once can't overwrite each other's
export function addEntries(versions, file = APPS_JSON, machine = process.env.COMPUTERNAME) {
  const text = fs.readFileSync(file, "utf8"), cfg = JSON.parse(text);
  const host = cfg.machines?.[machine];
  if (!host) throw new Error(`${machine} isn't in apps.json's machines`);
  for (const v of versions) {
    const old = cfg.apps[`throwaway-${v}`], e = entryFor(v, host);
    if (old) e.hosts = [...new Set([...old.hosts, host])];
    cfg.apps[`throwaway-${v}`] = e;
  }
  const out = JSON.stringify(cfg, null, 2) + "\n";
  fs.writeFileSync(file, text.includes("\r\n") ? out.replace(/\n/g, "\r\n") : out);
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2), only = args.includes("--no-apps-json"), versions = args.filter((a) => !a.startsWith("--"));
  if (!versions.length) { console.error("usage: node make-version-app.mjs <version> [<version> ...] [--no-apps-json]"); process.exit(2); }
  const made = [];
  for (const v of versions) {
    try { console.log(makeApp(v)); made.push(v); }
    catch (e) { console.error(`${v}: FAILED: ${e.message}${e.stdout ? `\n${e.stdout}`.slice(-1500) : ""}`); process.exitCode = 1; }
  }
  if (!only && made.length) addEntries(made);
}
