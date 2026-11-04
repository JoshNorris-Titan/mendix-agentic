// Who can see each widget, as the compiled build has it. Ported from Titan Time's
// tools/check_role_visibility.py (proven there 2026-09-10).
//
// The compiled build wraps many widgets in a check such as
//   _hasSomeRole("Administrator", "HR", "TitanManager")
// and most of those checks are NOT stored on the widget: Mendix derives them from the
// security of the action the widget runs. So a page write that drops or retargets an action
// changes who can see the widget, and nothing in the model's error check says so. Only the
// build shows it: deployment/web/pages/<Module>.<Page>.js. It needs a save and a run first.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const WRAPPER = /\$widgetId=\{"([^"]*)\$visibility"\}/g;
const ROLE_CALL = /"name":\s*"_hasSomeRole"\s*,\s*"parameters":\s*\[/g;
const LITERAL = /"value":\s*"([^"]*)"/g;

function balanced(text, start, opener = "{", closer = "}") {
  const b = text.indexOf(opener, start);
  if (b < 0) throw new Error("no group");
  let d = 1;
  let j = b + 1;
  while (d > 0) {
    if (j >= text.length) throw new Error("unbalanced");
    if (text[j] === opener) d++;
    else if (text[j] === closer) d--;
    j++;
  }
  return text.slice(b, j);
}

// Roles as a set: their order isn't something a page author controls.
function rolesIn(block) {
  const out = new Set();
  for (const m of block.matchAll(ROLE_CALL)) {
    const params = balanced(block, m.index + m[0].length - 1, "[", "]");
    for (const l of params.matchAll(LITERAL)) out.add(l[1]);
  }
  return [...out].sort();
}

// Compiled page text -> { widgetId: { roles, fingerprint } }.
export function extractGates(text) {
  const found = {};
  for (const m of text.matchAll(WRAPPER)) {
    const widget = m[1];
    if (found[widget]) continue;
    let block;
    try {
      block = balanced(text, text.indexOf("visible=", m.index + m[0].length));
    } catch {
      continue;
    }
    found[widget] = {
      roles: rolesIn(block),
      // The whole condition, so an edited expression is caught too, not just a role list.
      fingerprint: crypto.createHash("sha1").update(block.replace(/\s+/g, " ")).digest("hex").slice(0, 12),
    };
  }
  return found;
}

export const pagesDir = (checkoutDir) => path.join(checkoutDir, "deployment", "web", "pages");
const buildMarker = (checkoutDir) => path.join(checkoutDir, "deployment", "model", "model.mdp");

// When the last build ran (the marker every build rewrites; single page files are rewritten
// only when their content changed), or null when there is no build.
export function buildTime(checkoutDir) {
  try { return fs.statSync(buildMarker(checkoutDir)).mtimeMs; } catch { return null; }
}

// Gates for the named pages ("Module.Page"); every page when `only` is empty.
// A page with no compiled file maps to null.
export function scanGates(checkoutDir, only = []) {
  const dir = pagesDir(checkoutDir);
  const out = {};
  const names = only.length ? only : (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)) : []);
  for (const page of names) {
    try {
      out[page] = extractGates(fs.readFileSync(path.join(dir, `${page}.js`), "utf8"));
    } catch {
      out[page] = null;
    }
  }
  return out;
}

// Every difference between two scans, as lines. A page missing from either side is skipped
// with a note, never read as "every gate lost".
export function compareGates(before, after) {
  const findings = [];
  const notes = [];
  for (const page of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const b = before[page];
    const a = after[page];
    if (b == null || a == null) {
      notes.push(`${page}: no compiled page ${b == null ? "before" : "now"}, not compared`);
      continue;
    }
    for (const w of [...new Set([...Object.keys(b), ...Object.keys(a)])].sort()) {
      const short = w.split(".").pop();
      const bw = b[w];
      const aw = a[w];
      if (bw && !aw) findings.push(`LOST      ${page} :: ${short} (was shown only to: ${bw.roles.join(", ") || "an expression"})`);
      else if (aw && !bw) findings.push(`ADDED     ${page} :: ${short} (shown only to: ${aw.roles.join(", ") || "an expression"})`);
      else if (bw.roles.join() !== aw.roles.join()) findings.push(`ROLES     ${page} :: ${short}: before ${bw.roles.join(", ") || "(none)"}; now ${aw.roles.join(", ") || "(none)"}`);
      else if (bw.fingerprint !== aw.fingerprint) findings.push(`CONDITION ${page} :: ${short} (same roles, the condition changed)`);
    }
  }
  return { findings, notes };
}

// Proves compareGates can go red: a dropped gate, an emptied role list, a changed condition,
// and an unchanged scan that must stay quiet. Returns failure lines (empty = passed).
export function selfTest(base) {
  const page = Object.keys(base).find((p) => base[p] && Object.values(base[p]).some((w) => w.roles.length));
  if (!page) return ["SELF-TEST CANNOT RUN: no role-gated widget in the scan"];
  const widget = Object.keys(base[page]).find((w) => base[page][w].roles.length);
  const fails = [];
  const cases = [
    ["a dropped gate", (d) => delete d[page][widget]],
    ["an emptied role list", (d) => (d[page][widget].roles = [])],
    ["a changed condition", (d) => (d[page][widget].fingerprint = "000000000000")],
  ];
  for (const [label, mutate] of cases) {
    const after = structuredClone(base);
    mutate(after);
    if (!compareGates(base, after).findings.length) fails.push(`SELF-TEST FAIL: ${label} went undetected`);
  }
  if (compareGates(base, structuredClone(base)).findings.length) fails.push("SELF-TEST FAIL: an unchanged scan reported a change");
  return fails;
}
