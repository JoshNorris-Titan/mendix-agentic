// The decisions of an upgrade to a newer Studio Pro, apart from the machine (SPB-192), so the tests can reach them.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { compareVersions } from "../../studio-pro-authoring/scripts/lib/checkout.mjs";
import { fact, factsFor, warningsFor } from "../../../lib/studio-pro-versions.mjs";
export { compareVersions };

// The app's model files (mprcontents, format 2; settings and texts have theirs too) as { file: hash }, or null where the
// model is one file.
export function modelFiles(mpr) {
  const dir = path.join(path.dirname(mpr), "mprcontents"); if (!fs.existsSync(dir)) return null;
  return Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".mxunit")).map((f) => [f, createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex")]));
}
export const rewritten = (was, now) => ({ files: Object.keys(was).length, rewrites: Object.keys(was).filter((f) => now?.[f] !== was[f]).length });
// The branches git doesn't see as merged into head, newest first, or null when git didn't answer. One that is here and on a
// server at the same commit is named once. git: runs git in the app's folder, null when it fails.
export function openBranches(git, head) {
  const out = git("for-each-ref", "--sort=-committerdate", "--format=%(refname)%09%(objectname)%09%(symref)", "--no-merged", head, "refs/heads", "refs/remotes"), servers = git("remote");
  if (out === null || servers === null) return null;
  const refs = out.split("\n").filter(Boolean).map((l) => l.split("\t")).filter(([, , sym]) => !sym), here = new Set(refs.map(([r, c]) => `${r} ${c}`));
  const local = (r) => servers.split("\n").filter((s) => s && r.startsWith(`refs/remotes/${s}/`)).map((s) => `refs/heads/${r.slice(`refs/remotes/${s}/`.length)}`);
  return refs.filter(([r, c]) => !local(r).some((l) => here.has(`${l} ${c}`))).map(([r]) => r.replace(/^refs\/(heads|remotes)\//, ""));
}
const SHOWN = 6;
function branchWords(b) {
  if (!b) return "Which branches aren't merged into this one couldn't be told: git didn't answer";
  const which = "Branches git doesn't see as merged into this one, as far as this machine has fetched";
  if (!b.length) return `${which}: none seen`;
  return `${which}, newest first: ${b.slice(0, SHOWN).join(", ")}${b.length > SHOWN ? ` and ${b.length - SHOWN} more ("git branch -a --no-merged" in the app's folder lists them all)` : ""} (a squash merge, or a branch deleted on the server since, shows here too)`;
}
// What the move does to work on other branches, or null when it writes no model file anew.
// f: singleFile, or files and rewrites, or rewritesWhy (why they couldn't be counted); unmerged: openBranches' answer
function clashes(f) {
  const first = "merge what is wanted first", rest = "start nothing new until the upgrade is merged";
  const say = f.singleFile ? `the app's model is one file, and the move writes it anew, so any other branch that changes the model will clash with it: ${first}, and ${rest}`
    : f.rewritesWhy ? `couldn't tell how many of the app's model files the move writes anew (${f.rewritesWhy}); it can be most of them, and work on another branch then clashes with it: ${first}`
    : f.rewrites ? `the move writes ${f.rewrites} of the app's ${f.files} model files anew, so work on another branch will probably clash with it wherever it touches one of those: ${first}${f.rewrites * 2 >= f.files ? `, and ${rest}` : ""}` : null;
  return say && `${say}. ${branchWords(f.unmerged)}`;
}
export const branchFor = (to) => `upgrade/studio-pro-${to}`;

// One result file of `mx check -j`: each problem as { code, message, module, document, element }
export function readProblems(json) {
  const one = (e) => { const l = e.locations?.[0] ?? {}; return { code: e.code, message: e.message, module: l["module-name"] || "", document: l["document-name"] || "", element: l["element-name"] || "" }; };
  if (!json || !Array.isArray(json.errors)) return null;
  return { errors: json.errors.map(one), warnings: (json.warnings ?? []).map(one), deprecations: (json.deprecations ?? []).map(one) };
}
const key = (p) => [p.code, p.module, p.document, p.element, p.message].join("\n");
// those in `after` that weren't in `before`; the same problem twice counts twice
export function added(before, after) {
  const left = new Map();
  for (const p of before) left.set(key(p), (left.get(key(p)) || 0) + 1);
  return after.filter((p) => { const n = left.get(key(p)) || 0; if (n) left.set(key(p), n - 1); return !n; });
}
export const CODE_HELP = { CE0463: "a widget's definition changed: mx update-widgets, which convert runs, repairs it" };

// Problems by module, code and message, biggest first, with what probably mends them. modules: marketplace.mjs list --json
export function group(problems, modules = null) {
  const by = new Map();
  for (const p of problems) {
    const k = `${p.module}\n${p.code}\n${p.message}`;
    if (!by.has(k)) by.set(k, { module: p.module, code: p.code, message: p.message, count: 0, documents: [] });
    const g = by.get(k); g.count++; if (p.document && !g.documents.includes(p.document)) g.documents.push(p.document);
  }
  const market = new Map((modules ?? []).map((m) => [m.name, m]));
  return [...by.values()].sort((a, b) => b.count - a.count).map((g) => {
    const m = market.get(g.module);
    const mend = CODE_HELP[g.code] ?? (m?.state === "behind" ? `${m.name} is a Marketplace module and ${m.target} is out (installed ${m.installed}): updating it probably mends this`
      : m?.state === "unknown" ? `${m.name} is a Marketplace module, and whether a newer one is out couldn't be looked up (${m.why || "no reason given"}): look on the Marketplace`
      : m ? `${m.name} is a Marketplace module with nothing newer to update to: by hand in Studio Pro`
      : modules ? "in the project's own part of the app: Claude tries it over the connection" : "couldn't tell whose module it is");
    return { ...g, mend };
  });
}

// What the suite does on the version the project is on and doesn't, or hasn't been shown to, on the one it goes to: a plain line
// each. By the rows alone, so it says what works there now, not that this project has used it. The rows' other facts (which
// connection, the shape of a call) are only how a thing is asked, never something lost; the test sorts every fact into one of the two.
const LOST = {
  handsOff: (from, to) => `hands-off runs work on Studio Pro ${from} and aren't proven on ${to}: they stay off there until they are`,
  directCommit: (from, to) => `on ${from} the suite commits and pushes without a window, and that isn't proven on ${to}: there it goes through Studio Pro's own Commit window`,
  sideBySide: (from, to) => `two apps can be open side by side on ${from}, and that isn't proven on ${to}: there one has to be closed before another opens`,
  moduleUpdate: (from, to) => `on ${from} the suite updates a Marketplace module and keeps the project's changes in it, and that isn't proven on ${to}: there the update is done by hand in Studio Pro`,
  savesWrites: (from, to) => `on ${from} what Claude changes is saved by itself, and on ${to} it isn't, or that isn't proven: there it is on disk only once Studio Pro saves, which the suite asks it to`,
  accessRules: (from, to) => (fact(to, "accessRules") === "script"
    ? `on ${from} Claude can take a role off an access rule, and on ${to} it can't: there that is done by hand in Studio Pro; every other change to a rule still works`
    : `on ${from} Claude can change ${fact(from, "accessRules") === "script" ? "an access rule in place, all but taking a role off it" : "an access rule in place"}, and on ${to} it can't, or that isn't proven: there ${fact(to, "accessRules") === "retire" ? "the old rule is switched off and a corrected copy added, or it is done by hand in Studio Pro" : "it is done by hand in Studio Pro"}`),
  retrieveRange: (from, to) => `on ${from} Claude can set how many rows a retrieve fetches, and on ${to} it can't, or that isn't proven: there that is set by hand in Studio Pro`,
};
// how much a value lets the suite do: yes over no and not known, and the access rules' three levels
const RANK = { accessRules: ["retire", "script", "full"] };
const worth = (k, v) => (RANK[k] ? RANK[k].indexOf(v) : v === true ? 0 : -1);
export function lost(from, to) {
  const a = factsFor(from), b = factsFor(to); if (!a || !b) return [];
  return Object.keys(LOST).filter((k) => worth(k, a[k]) > worth(k, b[k])).map((k) => LOST[k](from, to));
}

// How long the app's paths may be on a version, on Windows: Mendix's 11.18.0 release notes. From there Studio Pro warns when
// it opens a versioned app from a longer folder. The .mpr limit is what it allows a new app: the copies it keeps in
// .mendix-cache have longer paths, and with one over the limit an app couldn't be opened or merged.
const PATHS = [{ from: "11.18.0", folder: 177, mpr: 210 }, { from: "0.0.0", folder: 259, mpr: Infinity }];
export function longPaths(mpr, to) {
  const max = PATHS.find((p) => compareVersions(to, p.from) >= 0), folder = path.dirname(mpr), over = [];
  if (folder.length > max.folder) over.push(`the app's folder path is ${folder.length} characters, and Studio Pro ${to} takes ${max.folder} for an app in version control, because git can't work with a longer one (comparing revisions, for example)`);
  if (mpr.length > max.mpr) over.push(`the path of its .mpr is ${mpr.length} characters, and ${to} takes ${max.mpr}: over that, opening or merging the app can fail`);
  return over.length ? `${over.join("; ")}. Move the app to a shorter folder before the upgrade, and set the new place in .claude/mendix-project.json: ${folder}` : null;
}

// Reasons not to go on, and things to know. facts: see ready() in upgrade.mjs
export function judge(f) {
  const stop = [], know = [];
  if (!/^\d+\.\d+\.\d+$/.test(String(f.to ?? ""))) stop.push(`"${f.to}" isn't a Studio Pro version like 11.17.0`);
  else if (compareVersions(f.to, f.from) <= 0) stop.push(`${f.to} isn't newer than the app's ${f.from}`);
  if (f.savedBy && f.savedBy !== f.from) stop.push(`the app was last saved by Studio Pro ${f.savedBy}, not the ${f.from} its settings name; settle that first`);
  if (!f.installed) stop.push(`Studio Pro ${f.to} isn't installed on this machine`);
  if (!f.git) stop.push("the checkout isn't its own git repository, so a failed upgrade couldn't be put back");
  if (f.dirty) stop.push(`the checkout has ${f.dirty} uncommitted change(s); commit them first`);
  if (f.branchExists) stop.push(`the branch ${branchFor(f.to)} is already there (${f.branchExists}), from an earlier upgrade or another machine: look at it first, and delete it, here and on the server, only if it isn't needed`);
  if (f.sameFolder) stop.push("the app's folder is the workspace folder itself, and this needs the app in a folder of its own");
  if (f.ownMx) stop.push("MENDIX_MX is set, and it would stand in for both versions' mx; unset it for this");
  if (f.behind) stop.push(`the checkout is ${f.behind} commit(s) behind the server; pull first`);
  if (!f.savedBy) know.push(`couldn't read which Studio Pro last saved the app${f.savedByWhy ? ` (${f.savedByWhy})` : ""}; its settings say ${f.from}`);
  if (f.behind === null) know.push("couldn't compare the checkout with the server; pull before converting");
  const long = f.mpr && longPaths(f.mpr, f.to); if (long) know.push(long);
  // supported means it has a row of its own; what the project has now and would do without there is said by name
  const clash = clashes(f); if (clash) know.push(clash);
  if (!factsFor(f.to)) know.push(`the suite hasn't been proven on Studio Pro ${f.to}: expect some of its steps to refuse or need care`);
  know.push(...lost(f.from, f.to));
  for (const w of warningsFor(f.to)) know.push(`on ${f.to}, ${w}`);
  if (f.java && !f.jdk) know.push(`the app needs Java ${f.java} and no such JDK was found on this machine`);
  if (f.java && f.javaBefore && f.java !== f.javaBefore) know.push(`Java moves from ${f.javaBefore} to ${f.java}: the project's own Java code has to compile on it, and so do the servers`);
  return { stop, know };
}

// whether one of these command lines (one a line) is a Studio Pro started on this app
export function namesApp(commandLines, mpr) {
  const plain = (s) => String(s).replace(/\\/g, "/").toLowerCase(), want = plain(mpr);
  return String(commandLines).split(/\r?\n/).some((l) => { const at = plain(l).indexOf(want); return at >= 0 && /^("|'|\s|$)/.test(plain(l).slice(at + want.length)); });
}

// studioProVersion in the settings file's own text, so its comments, order and spacing stay
export function setVersion(text, from, to) {
  const re = /("studioProVersion"\s*:\s*")([^"]*)(")/g;
  const found = [...text.matchAll(re)];
  if (found.length !== 1 || found[0][2] !== from) return null;
  return text.replace(re, `$1${to}$3`);
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const table = (head, rows, none) => (rows.length ? `<div class="t"><table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table></div>` : `<p class="none">${esc(none)}</p>`);
// The one page at the end. notes: { fixed: [{what, how}], person: [{where, what}], screens: [{name, why}], ran: "<what the local run showed>" }
export function resultPage({ name, from, to, branch, main = "the main line", merged = false, before, now, fresh, freshDeprecations, notes = {}, modules = [], date }) {
  const left = group(fresh, modules);
  const person = [...(notes.person ?? []).map((p) => [p.where, p.what]), ...left.map((g) => [g.documents.join(", ") || g.module, `${g.count} × ${g.message} (${g.code})`])];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)}: Studio Pro ${esc(to)}</title><style>
:root{--bg:#fafaf8;--fg:#1d2126;--mut:#5b6470;--line:#d9dce0;--ok:#1b7a43;--bad:#b3341f;--card:#fff}
@media(prefers-color-scheme:dark){:root{--bg:#15181c;--fg:#e8eaed;--mut:#a0a8b3;--line:#333a42;--ok:#5fc98a;--bad:#ff8f7a;--card:#1d2126}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,"Segoe UI",sans-serif}main{max-width:60rem;margin:auto;padding:2rem 1rem 4rem}
h1{font-size:1.7rem;margin:0 0 .3rem}h2{font-size:1.15rem;margin:2.2rem 0 .6rem}.sub,.none{color:var(--mut)}.state{font-size:1.15rem;font-weight:600;margin:1.2rem 0}.ok{color:var(--ok)}.bad{color:var(--bad)}
.t{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:8px}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:.55rem .8rem;border-top:1px solid var(--line)}tr:first-child th{border-top:0;color:var(--mut);font-weight:600;font-size:.9rem}</style></head><body><main>
<h1>${esc(name)}: Studio Pro ${esc(from)} to ${esc(to)}</h1><p class="sub">${esc(date)}. ${merged ? `Merged into ${esc(main)}.` : merged === null ? `On the branch ${esc(branch)}; couldn't tell whether ${esc(main)} has it.` : `On the branch ${esc(branch)}; ${esc(main)} doesn't have it yet.`}</p>
<p class="state ${fresh.length ? "bad" : "ok"}">${fresh.length ? `${fresh.length} new error(s) left` : "No new errors"} (${before.errors.length} before, ${now.errors.length} now)</p>
<p>${esc(notes.ran || "Not run locally yet.")}</p>
<h2>What still needs a person</h2>${table(["Where", "What"], person, "Nothing.")}
<h2>Screens to look at</h2>${table(["Screen", "Why"], (notes.screens ?? []).map((s) => [s.name, s.why]), "None listed.")}
<h2>What was fixed</h2>${table(["What", "How"], (notes.fixed ?? []).map((f) => [f.what, f.how]), "Nothing needed fixing.")}
<h2>Works, but Mendix is phasing it out</h2>${table(["Where", "What"], group(freshDeprecations).map((g) => [g.documents.join(", ") || g.module, `${g.count} × ${g.message}`]), "Nothing new.")}
</main></body></html>\n`;
}
