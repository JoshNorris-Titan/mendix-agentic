// Does the app have an error? Asked before a commit over Studio Pro's connection (SPB-300). Studio Pro's Commit window asks
// "The project contains errors. Do you still want to commit?", and the suite answers No. Its vc_commit asks nothing
// and commits (seen on each version from 11.15.0 to 11.18.0, tested-limits.md). So lib/direct-vc.mjs's callers (the handler
// guard, vc.mjs) ask here first: Studio Pro's own list of errors for the whole app, and a clean one only when it can be
// believed (lib/error-check.mjs: right after opening it says "none" whatever is wrong). commit.mjs has its own whole-app
// check (mx check) just before it commits, so it doesn't come here.
//
//   appErrors({ root, project, port }) → { state: "clean" | "errors" | "unknown", errors: [text], count, why, constants }
//     errors   Studio Pro (or mx check, on the saved app) lists errors: nothing may be committed
//     unknown  it can't be told, with why: nothing may be committed over the connection. Studio Pro's window still can: it
//              asks for itself
//     constants  how many private constants without a value here Studio Pro counts as errors (CE7159). Only this computer
//              lacks them and the commit doesn't carry them, so they aren't counted: private-constants.mjs names them
//     other    another app's Studio Pro answers on the port (lib/connection-owner.mjs), with why: its list says nothing of this app
//   appErrorsWithin(root, ms) → the same, for a hook with little time: asked in a process of its own, which goes on after ms;
//     { state: "unknown", running: true } then, and asking again is quick once it has ended
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BY_HAND, whoServes } from "./connection-owner.mjs";
import { connect, resultText } from "./mcp-rpc.mjs";
import { fact } from "./studio-pro-versions.mjs";
import { results } from "./lisp.mjs";
import { BUSY, cleanCounts, studioProNow } from "./error-check.mjs";

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// one question for the whole app; "documents" (up to 11.14) has none, and no commit over the connection either
const QUESTION = {
  filters: ["ped_check_errors", { filters: { severities: ["error"] } }],
  script: ["lisp_run_script", { script: "(check-errors :severities (error))" }],
};
// a private constant without a value, in Studio Pro's words
export const CONSTANT = /private constant values that require a value/i;

// Studio Pro's answer → { clean } | { errors, count, constants } | { busy } | { why }
export function parseList(kind, text) {
  const t = kind === "script" ? results(String(text ?? "")).join("\n") : String(text ?? "");
  if (BUSY.test(t)) return { busy: true };
  if (kind === "script" ? /^\s*No problems found/.test(t) : /^\s*No errors found\./.test(t)) return { clean: true };
  const lines = kind === "script"
    ? [...t.matchAll(/\(error\s+"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"))
    : t.split("\n").filter((l) => /^\s*-\s*\[error\]/i.test(l)).map((l) => l.replace(/^\s*-\s*\[error\]\s*/i, "").trim());
  const total = Number((kind === "script" ? t.match(/:page\s+\(\s*\d+\s+\d+\s+(\d+)\s*\)/) : t.match(/out of\s+(\d+)/i))?.[1] ?? lines.length);
  if (!lines.length) return { why: `Studio Pro's answer isn't a list of errors: ${t.replace(/\s+/g, " ").trim().slice(0, 200) || "(empty)"}` };
  const errors = lines.filter((l) => !CONSTANT.test(l)), constants = lines.length - errors.length;
  // more than one page: what isn't shown counts as errors
  const count = Math.max(errors.length, total - constants);
  return count ? { errors, count, constants } : { clean: true, constants };
}

export async function appErrors({ root, project, port = project?.mcpPort, tries = 40, every = 3000, owner = whoServes, counts = cleanCounts }) {
  const kind = fact(project?.studioProVersion, "errorCheck"), unknown = (why) => ({ state: "unknown", errors: [], count: 0, why });
  if (!QUESTION[kind]) return unknown(`Studio Pro ${project?.studioProVersion ?? "(no version)"} has no list of errors for the whole app over its connection`);
  const who = owner(port, project.mprPath);
  if (who.is === "other") return { ...unknown(`${who.text}. ${BY_HAND}`), state: "other" };
  if (who.is !== "own") return unknown(`the connection isn't proven to be this app's: ${who.why}`);
  let rpc = null;
  const ask = async (name, args) => { rpc ??= (await connect(port, { timeoutMs: 40000, client: "mendix-agentic-commit-check" })).rpc; return resultText(await rpc("tools/call", { name, arguments: args })); };
  const stateDir = path.join(root, ".claude", "state");
  let seen = false, last = "Studio Pro didn't answer";
  for (let i = 0; i < tries; i++) {
    let r; try { r = parseList(kind, await ask(...QUESTION[kind])); } catch (e) { r = { why: `Studio Pro couldn't be asked: ${String(e.message ?? e).split("\n")[0]}` }; }
    if (r.busy) { last = "Studio Pro is still checking the app"; await pause(every); continue; }
    if (r.why) { last = r.why; if (i >= 2) break; await pause(every); continue; }
    // its list lags a second or two behind a change that put an error right: asked once more
    if (r.errors && !seen) { seen = true; await pause(every); continue; }
    if (r.errors) return { state: "errors", ...r };
    // a name that is no document's: any error mx check finds in the app counts
    const c = await counts({ root, stateDir, project, studioPro: studioProNow(project, port), kind, ask, docs: [{ name: "(whole app)" }], everything: true });
    if (c.again) { last = "the app was changed each time it was checked"; continue; }
    if (c.errors) return { state: "errors", errors: c.errors, count: c.errors.length, constants: r.constants ?? 0, saved: true };
    if (c.ok) return { state: "clean", errors: [], count: 0, constants: r.constants ?? 0 };
    return unknown(String(c.why).replace(/\. If that can't be put right, park the document[^]*$/, ""));
  }
  return unknown(last);
}

export function appErrorsWithin(root, ms, port = null) {
  return new Promise((done) => {
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url), root, String(port ?? "")], { detached: true, stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    let out = "";
    const end = (r) => { clearTimeout(timer); c.stdout.destroy(); c.unref(); done(r); };
    const timer = setTimeout(() => end({ state: "unknown", running: true, errors: [], count: 0, why: "the app is still being checked for errors" }), ms);
    c.stdout.on("data", (d) => (out += d));
    c.on("error", (e) => end({ state: "unknown", errors: [], count: 0, why: `the check for errors didn't run: ${e.message}` }));
    c.stdout.on("end", () => { let r = null; try { r = JSON.parse(out); } catch {} end(r ?? { state: "unknown", errors: [], count: 0, why: "the check for errors gave no answer" }); });
  });
}

// What a check that outlasted its asker came to, for the next one who asks (lib/direct-vc.mjs errorsBefore): { asked, ended, state, why }
export const checkFile = (root) => path.join(root, ".claude", "state", "commit-check.json");
export const readCheck = (root) => { try { return JSON.parse(fs.readFileSync(checkFile(root), "utf8")); } catch { return null; } };
export const noteCheck = (root, v) => { try { fs.mkdirSync(path.dirname(checkFile(root)), { recursive: true }); fs.writeFileSync(checkFile(root), JSON.stringify(v)); } catch {} };

// "2 errors: ...; ...", for a refusal
export const named = (r, n = 5) => `${r.count} error${r.count === 1 ? "" : "s"}${r.saved ? " (found by mx check in the saved app)" : ""}: ${r.errors.slice(0, n).map((e) => e.replace(/\s+/g, " ").replace(/\.\s*$/, "").slice(0, 240)).join("; ")}${r.count > Math.min(n, r.errors.length) ? `; and ${r.count - Math.min(n, r.errors.length)} more` : ""}`;

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const { readSettings } = await import("./settings.mjs");
  const root = process.argv[2], project = readSettings(root);
  let r; try { r = !project || project.error ? { state: "unknown", errors: [], count: 0, why: `no readable settings in ${root}` } : await appErrors({ root, project, port: Number(process.argv[3]) || project.mcpPort }); }
  catch (e) { r = { state: "unknown", errors: [], count: 0, why: `the check for errors failed: ${String(e.message ?? e).split("\n")[0]}` }; }
  if (r.state === "unknown") noteCheck(root, { ...readCheck(root), ended: Date.now(), why: r.why });
  // the one who asked may have gone
  process.stdout.on("error", () => process.exit(0));
  process.stdout.write(JSON.stringify(r), () => process.exit(0));
}
