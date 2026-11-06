// A workspace's settings (.claude/mendix-project.json) for the starter's own scripts, read through the suite's one
// reader (the mendix-agentic plugin's lib/settings.mjs, SPB-109/SPB-124), so they get the same defaults as every
// hook and skill: checkout "main" when unset, checkoutDir resolved, mirror.* filled in, wrongly-typed fields in
// `problems`. The starter is its own plugin and can't import the suite by a relative path, so this runs the
// suite's `node lib/settings.mjs --workspace <ws>` command through scripts/suite.mjs, which finds the suite.
//
//   readProjectSettings(workspace) -> { settings } | { error }
//   setProjectSetting(workspace, "a.b", value)   writes one field into the file, keeping every other field
import { spawnSync } from "node:child_process";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SUITE_RUNNER = join(dirname(fileURLToPath(import.meta.url)), "suite.mjs");
export const SETTINGS_FILE = join(".claude", "mendix-project.json");

const same = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

export function readProjectSettings(workspace) {
  const ws = resolve(workspace);
  const r = spawnSync(process.execPath, [SUITE_RUNNER, "lib/settings.mjs", "--workspace", ws], {
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: ws },
  });
  const why = (r.stderr || r.stdout || "").trim().split(/\r?\n/).pop();
  if (r.status !== 0) return { error: why || `the suite's settings reader exited ${r.status}` };
  let settings;
  try { settings = JSON.parse(r.stdout); } catch (e) { return { error: `the suite's settings reader printed no settings: ${e.message}` }; }
  // The reader walks up from --workspace to the nearest settings file; a parent folder's file is not this workspace's.
  if (!settings.workspace || !same(settings.workspace, ws)) return { error: `${join(ws, SETTINGS_FILE)} does not exist` };
  return { settings };
}

export function setProjectSetting(workspace, dotted, value) {
  const file = join(resolve(workspace), SETTINGS_FILE);
  const original = readFileSync(file, "utf8");
  const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
  const text = original.slice(bom.length);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const indent = (text.match(/^[{[][ \t]*\r?\n([ \t]+)\S/) || [])[1] || "  ";
  const raw = JSON.parse(text);
  const keys = dotted.split(".");
  let o = raw;
  for (const [i, k] of keys.slice(0, -1).entries()) {
    if (o[k] === undefined) o[k] = {};
    // A parent set to something that isn't a block ("mirror": true) is the project's mistake to fix, never overwritten.
    else if (o[k] === null || typeof o[k] !== "object" || Array.isArray(o[k])) throw new Error(`${keys.slice(0, i + 1).join(".")} in ${file} is not a block ({ ... }); nothing written`);
    o = o[k];
  }
  const before = o[keys.at(-1)];
  if (before === value) return false;
  o[keys.at(-1)] = value;
  // The file's own byte-order mark, line ending and indent are kept; written to a temporary file, then renamed.
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, bom + JSON.stringify(raw, null, indent).replace(/\n/g, eol) + eol);
    renameSync(tmp, file);
  } catch (e) {
    try { rmSync(tmp, { force: true }); } catch {}
    throw e;
  }
  return true;
}
