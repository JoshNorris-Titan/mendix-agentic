// Private constants with no value in the active run configuration (SPB-125). Studio Pro counts each as an error
// (CE7159: "The active configuration contains private constant values that require a value to be entered") and its
// commit then refuses with "the app has errors", while mx check and check-all.mjs report 0: the value isn't in the
// model, so neither sees it. This names them before a commit, with how to fix each.
//
// Where the two halves live (found on studio-box-2, 2026-12-21, spb-072-proof on 11.17.0, and WebCoQuote on 11.12.2):
//   * the model (Settings$ProjectSettings > Settings$ConfigurationSettings > configurations > ConstantValues): a
//     constant's override in a configuration whose SharedOrPrivateValue is a Settings$PrivateValue, which has no value
//     field at all. Read from the checkout on disk (mprcontents, MPR v2; the .mpr's Unit table, MPR v1): the last save.
//   * the value: %LOCALAPPDATA%\Mendix\Settings.sqlite, the ModelerSettings row of the Studio Pro version, JSON
//     ProjectSpecificSettings[<the .mpr's path>].Secrets["StudioPro.Settings.<configuration name>.ConstantValue.<Module.Constant>"],
//     the value's UTF-8 bytes protected with Windows DPAPI for the current user, with Studio Pro's fixed additional
//     entropy (the three bytes 4D 58 0D, "MX\r": Mendix.Modeler.Utility.Windows DataProtector, the same in 11.12.2,
//     11.12.6, 11.15.0 and 11.17.0). A value Studio Pro stored on this machine decrypts with it (proven live on
//     11.17.0); one made by another Windows user or machine (a copied Settings.sqlite) doesn't, and Studio Pro then
//     counts it as missing (spb-072-proof on box 2). The same entry holds ActiveConfigurationID, the configuration
//     Studio Pro runs and checks ("" until one is picked: then, assumed, the first configuration).
//   * Studio Pro writes a value entered in App Settings to Settings.sqlite only when it closes (11.17.0, seen live:
//     nothing written on entry or on the model's save, the value written at a normal close), so a value entered in the
//     open Studio Pro isn't visible here until Studio Pro has been closed and reopened.
// Studio Pro keys the entry by the spelling of the path it was opened with (C:\a\App.mpr and C:/a/App.mpr are two
// entries). When the spelling Studio Pro has open is known (its command line, when the .mpr.lock names a running one)
// and has an entry, that entry alone gives the active configuration and the values; a value only under another
// spelling is a note, not a refusal (refused only when no spelling has one). Otherwise every entry is read: entries
// that disagree on the active configuration, or none recorded in an app with more than one (Studio Pro's "first one"
// is assumed, proven only with one configuration), give notes and no refusal.
// A commit over Studio Pro's connection (vc_commit) asks nothing and goes through all the same (SPB-300), and doesn't carry the
// gap, which is this computer's only: the callers pass noteOnly there, and the gaps are notes.
//
// Read-only throughout. A value is never printed, logged or returned: only whether it is there and can be read.
//
//   node lib/private-constants.mjs [--workspace <dir>] [--json]
//     exit 0: none missing (notes may follow); 1: some missing (each named, with the fix); 2: couldn't check (said why)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { decode, clean } from "../skills/studio-pro-authoring/scripts/lib/bson.mjs";

const PS_TYPE = "Settings$ProjectSettings";
// Studio Pro's DPAPI additional entropy (see above)
export const STUDIO_PRO_ENTROPY = [0x4d, 0x58, 0x0d];
// the machine's Studio Pro settings file, or null when LOCALAPPDATA isn't set
export const SETTINGS_SQLITE = () => (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Mendix", "Settings.sqlite") : null);
export const secretKey = (config, constant) => `StudioPro.Settings.${config}.ConstantValue.${constant}`;
const samePath = (a, b) => path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase();
// one spelling of a path as typed: case aside, the slashes kept (Studio Pro keys by the spelling)
const spelling = (p) => String(p).toLowerCase();

// The app's run configurations, from the checkout on disk: [{ id, name, privates: [constant, ...] }], in model order.
// Throws when there is no project settings unit to read.
export function readConfigurations(mpr) {
  const dir = path.dirname(mpr);
  const root = path.join(dir, "mprcontents");
  const found = [];
  const take = (buf, where) => {
    if (!buf.includes(PS_TYPE)) return;
    let u;
    try { u = decode(buf); } catch (e) { throw new Error(`${where} names ${PS_TYPE} but can't be read: ${e.message}`); }
    if (u.$Type === PS_TYPE) found.push({ where, unit: u });
  };
  if (fs.existsSync(root)) {
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".mxunit")) take(fs.readFileSync(p), p);
      }
    })(root);
  } else {
    // MPR v1: the units are in the .mpr itself
    const db = new DatabaseSync(mpr, { readOnly: true });
    try {
      for (const r of db.prepare("SELECT Contents FROM Unit").all()) if (r.Contents) take(Buffer.from(r.Contents), mpr);
    } catch (e) { throw new Error(`couldn't read the units in ${mpr}: ${e.message}`); }
    finally { db.close(); }
  }
  if (found.length !== 1) throw new Error(`${found.length} ${PS_TYPE} units in ${fs.existsSync(root) ? root : mpr}, not one`);
  const configs = [];
  for (const part of clean(found[0].unit.Settings ?? [], true)) {
    if (part?.$Type !== "Settings$ConfigurationSettings") continue;
    for (const c of part.Configurations ?? []) {
      const privates = (c.ConstantValues ?? []).filter((v) => v?.SharedOrPrivateValue?.$Type === "Settings$PrivateValue").map((v) => v.ConstantId);
      configs.push({ id: c.$ID, name: c.Name, privates });
    }
  }
  return configs;
}

// What Studio Pro <version> keeps on this machine for this .mpr: every entry for the same file (any spelling of its
// path), each { key, active, secrets: { name: blob } }; [] when Studio Pro has never opened it. Throws (so the check
// says it couldn't run) when there is no settings file to read or no row for the version: then nothing is known.
// An error never quotes the file's text (it holds the blobs).
export function readStored(version, mpr, { file = SETTINGS_SQLITE() } = {}) {
  if (!file) throw new Error("LOCALAPPDATA isn't set, so Studio Pro's settings can't be found");
  if (!fs.existsSync(file)) throw new Error(`there is no ${file}, so the values Studio Pro keeps can't be read`);
  let row;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA query_only = ON");
    row = db.prepare("select Settings from ModelerSettings where Version = ?").get(version);
  } catch (e) { throw new Error(`couldn't read ${file} (${String(e.message).split("\n")[0].slice(0, 120)})`); }
  finally { db.close(); }
  if (!row) throw new Error(`${file} has no settings for Studio Pro ${version}`);
  let all;
  try { all = JSON.parse(row.Settings).ProjectSpecificSettings ?? {}; } catch { throw new Error(`Studio Pro ${version}'s settings in ${file} aren't readable JSON`); }
  return Object.entries(all).filter(([k]) => samePath(k, mpr))
    .map(([key, s]) => ({ key, active: s?.ActiveConfigurationID || "", secrets: s?.Secrets && typeof s.Secrets === "object" ? s.Secrets : {} }));
}

// The spelling of the .mpr's path the Studio Pro open on it was started with (its command line): { spelling, note }.
// spelling null: none open, opened from inside Studio Pro (no path on its command line), or Windows didn't say in
// time (then a note). At most 10 s, so a hook's own limit (guard-handlers.mjs, 120 s) is never near.
export const LOOK_TIMEOUT_MS = 10000;
export function openSpellingInfo(mpr) {
  if (process.platform !== "win32") return { spelling: null, note: null };
  let pid;
  try { pid = Number(JSON.parse(fs.readFileSync(`${mpr}.lock`, "utf8")).ProcessId); } catch { return { spelling: null, note: null }; }
  if (!Number.isInteger(pid) || pid <= 0) return { spelling: null, note: null };
  let line;
  try {
    line = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command",
      `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}'; if ($p -and $p.Name -match '^studiopro') { $p.CommandLine }`],
    { encoding: "utf8", timeout: LOOK_TIMEOUT_MS, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch (e) {
    return { spelling: null, note: `note: couldn't tell which spelling of the app's path Studio Pro has open (${e.code === "ETIMEDOUT" || e.signal ? "no answer from Windows within 10 s" : "Windows didn't say"}); every spelling's settings were read` };
  }
  if (!line) return { spelling: null, note: null };
  const args = [...line.matchAll(/"([^"]+)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
  return { spelling: args.find((a) => /\.mpr$/i.test(a) && samePath(a, mpr)) ?? null, note: null };
}
export const openSpelling = (mpr) => openSpellingInfo(mpr).spelling;

// Whether each DPAPI blob decrypts for this Windows user with Studio Pro's entropy: "ok", "empty" (decrypts to
// nothing) or "bad". One PowerShell call (10 s at most); the blobs go in on stdin and only those words come back,
// never a value. Off Windows, or when the call fails or runs out of time: "unknown".
export function dpapiStates(blobs) {
  if (!blobs.length) return [];
  if (process.platform !== "win32") return blobs.map(() => "unknown");
  const entropy = STUDIO_PRO_ENTROPY.map((b) => `0x${b.toString(16)}`).join(",");
  const script = "Add-Type -AssemblyName System.Security; $in = [Console]::In.ReadToEnd() -split \"`n\" | Where-Object { $_.Trim() }; " +
    `$e = [byte[]](${entropy}); ` +
    "foreach ($l in $in) { try { $b = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($l.Trim()), $e, 'CurrentUser'); if ($b.Length -gt 0) { 'ok' } else { 'empty' } } catch { 'bad' } }";
  try {
    // base64 has no white space; any in a stored text would split it across lines
    const out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { input: blobs.map((b) => String(b).replace(/\s+/g, "")).join("\n"), encoding: "utf8", timeout: LOOK_TIMEOUT_MS, stdio: ["pipe", "pipe", "ignore"] });
    const words = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return words.length === blobs.length ? words : blobs.map(() => "unknown");
  } catch { return blobs.map(() => "unknown"); }
}

const WHY = {
  none: "no value is stored for it on this machine",
  unreadable: "a value is stored, but this Windows user can't read it (it was set on another machine or by another user, e.g. a copied checkout or Settings.sqlite)",
  empty: "the value stored for it is empty",
};
const configArg = (config) => (config === "Default" ? "" : ` -Config '${String(config).replace(/'/g, "''")}'`);
const uniq = (xs) => [...new Set(xs)];

// One configuration's private constants. use: the entries Studio Pro reads (the open spelling's, else all);
// stored: every entry for the app. → { missing, ok, notes, untested }
function valuesFor(config, use, stored, decrypt) {
  const missing = [], ok = [], notes = [];
  let untested = false;
  const others = stored.filter((s) => !use.includes(s));
  for (const constant of config.privates) {
    const k = secretKey(config.name, constant);
    const held = stored.filter((s) => typeof s.secrets[k] === "string" && s.secrets[k]);
    if (!held.length) { missing.push({ constant, why: "none" }); continue; }
    const states = decrypt(held.map((s) => s.secrets[k]));
    if (states.includes("unknown")) untested = true;
    const good = held.filter((_, i) => states[i] === "ok" || states[i] === "unknown");
    if (!good.length) { missing.push({ constant, why: states.includes("empty") ? "empty" : "unreadable" }); continue; }
    ok.push(constant);
    const goodUse = good.filter((s) => use.includes(s));
    if (!goodUse.length) notes.push(`note: ${constant} has a value only under ${good.map((s) => s.key).join(", ")}, not under ${use.map((s) => s.key).join(", ")}, the spelling of the app's path Studio Pro has open, so Studio Pro may count it as missing (not refused: some spelling has it)`);
    else if (others.length === 0 && good.length < stored.length) notes.push(`note: ${constant}'s value is stored only under ${good.map((s) => s.key).join(", ")}; Studio Pro keeps its settings per spelling of the app's path, so opened by another spelling it may count the value as missing`);
  }
  return { missing, ok, notes, untested };
}

// The check itself, from what was read. openAs: the spelling Studio Pro has the app open under, or null.
// → { config, missing: [{ constant, why }], ok: [constant], notes: ["note: ..."], uncertain: bool }
// why: "none" (no value stored on this machine), "unreadable" (stored, but this Windows user can't decrypt it: made on
// another machine or by another user), "empty" (stored, empty). A value whose state couldn't be tested counts as there,
// with a note. uncertain: which configuration is active can't be told (the entries disagree, or none is recorded in an
// app with more than one: Studio Pro's "first one" rule is assumed, proven only with one configuration); then nothing
// is missing and each candidate's gaps are notes.
export function judge(configs, stored, { decrypt = dpapiStates, openAs = null } = {}) {
  const notes = [];
  if (!configs.length) return { config: null, missing: [], ok: [], notes, uncertain: false };
  let use = stored;
  if (openAs) {
    const open = stored.find((s) => spelling(s.key) === spelling(openAs));
    if (open) use = [open];
    else if (stored.length) notes.push(`note: Studio Pro has the app open as ${openAs}, which has no settings entry yet (Studio Pro writes one when it closes), so ${stored.map((s) => s.key).join(", ")} ${stored.length > 1 ? "were" : "was"} read instead; Studio Pro may not use ${stored.length > 1 ? "them" : "it"}`);
  }
  const first = configs[0];
  const resolved = use.map((s) => ({ s, c: configs.find((c) => s.active && c.id === s.active) ?? null }));
  for (const r of resolved) if (r.s.active && !r.c) notes.push(`note: ${r.s.key} names an active run configuration (${r.s.active}) that is no longer in the app; Studio Pro is assumed to use the first one, '${first.name}'`);
  const assumed = !use.length || resolved.some((r) => !r.c);
  const candidates = uniq([...resolved.filter((r) => r.c).map((r) => r.c), ...(assumed ? [first] : [])]);
  const certain = candidates.length === 1 && (!assumed || configs.length === 1 || resolved.some((r) => r.c === first));
  if (certain) {
    const [config] = candidates;
    if (assumed && configs.length === 1 && !resolved.some((r) => r.c)) notes.push(`note: no active run configuration is recorded for this app; its only one, '${config.name}', is used`);
    const v = valuesFor(config, use, stored, decrypt);
    if (v.untested) notes.push("note: whether the stored values can be read couldn't be tested (Windows' DPAPI didn't answer, or this isn't Windows); they were counted as present");
    return { config: config.name, missing: v.missing, ok: v.ok, notes: [...notes, ...v.notes], uncertain: false };
  }
  notes.push(candidates.length > 1
    ? `note: Studio Pro's settings for this app disagree on the active run configuration (${candidates.map((c) => `'${c.name}'`).join(", ")}), and it can't be told which one Studio Pro uses, so nothing is refused`
    : `note: ${resolved.some((r) => r.s.active && !r.c) ? "the active run configuration recorded for this app no longer exists" : "no active run configuration is recorded for this app"} and it has ${configs.length}; Studio Pro is assumed to use the first one, '${first.name}' (assumed: only proven with one configuration), so nothing is refused`);
  let untested = false;
  for (const c of candidates) {
    const v = valuesFor(c, use, stored, decrypt);
    untested ||= v.untested;
    notes.push(v.missing.length
      ? `note: if '${c.name}' is the active one, these private constants have no value on this machine and Studio Pro will count each as an error (CE7159): ${v.missing.map((m) => `${m.constant} (${WHY[m.why]})`).join("; ")}`
      : `note: if '${c.name}' is the active one, its private constants all have a value`);
  }
  if (untested) notes.push("note: whether the stored values can be read couldn't be tested (Windows' DPAPI didn't answer, or this isn't Windows); they were counted as present");
  return { config: candidates.map((c) => c.name).join(" / "), missing: [], ok: [], notes, uncertain: true };
}

// The report: lines naming each missing constant and the fix. Lines starting "note:" never refuse anything.
export function describe(result, { version, mpr } = {}) {
  const notes = result.notes ?? [];
  if (result.uncertain) return notes;
  if (!result.missing.length) return [`private constants: every private constant in configuration '${result.config ?? "(none)"}' has a value on this machine${result.ok.length ? ` (${result.ok.join(", ")})` : ""}`, ...notes];
  const lines = [`PRIVATE CONSTANTS WITHOUT A VALUE in the active run configuration '${result.config}'. Studio Pro counts each as an error (CE7159 \"private constant values that require a value to be entered\") and refuses the commit with \"the app has errors\", though mx check and check-all.mjs show 0:`];
  for (const m of result.missing) lines.push(`  - ${m.constant}: ${WHY[m.why]}`);
  lines.push(`How to fix: in Studio Pro${version ? ` ${version}` : ""}, App > Settings > Configurations > '${result.config}' > Edit > Constants: select each constant above, Edit, and enter its value under Private (only Josh has the real values; this machine keeps them outside the model and git). On a proof copy or the throwaway, the hands-off private-value.ps1 sets one from a value file (skills/autonomous/scripts/private-value.ps1 -Constant <Module.Constant> -ValueFile <path>${configArg(result.config)}). If the constant shouldn't be private in this configuration, change its override to a shared value or remove it there, as a model change. Studio Pro writes an entered value to this machine's settings only when it closes, so then close Studio Pro normally and open it again before committing again.`);
  lines.push(...notes);
  if (mpr) lines.push(`(read from ${mpr} as last saved, and Studio Pro's settings on this machine; values are never shown)`);
  return lines;
}

// Where Studio Pro's commit over its connection (vc_commit) goes: the gaps are notes and the commit goes ahead.
export const NOTE_ONLY = "note: a commit over Studio Pro's connection (vc_commit) isn't stopped by these: they aren't in what is committed, only missing on this computer. Should it go through Studio Pro's Commit window instead, that one stops at them:";
const asNotes = (lines) => [NOTE_ONLY, ...lines.map((l) => (/^note:/.test(l) ? l : `note: ${l.trim().replace(/ and refuses the commit with "the app has errors"/, "")}`))];

// One call for the callers (vc.mjs, lib/direct-vc.mjs, commit.mjs; synchronous, so a hook can use it):
// { checked: true, refuse, missing, uncertain, lines, ... } or { checked: false, reason }. refuse: missing values on a
// route that refuses (not noteOnly). version: the Studio Pro version whose settings hold the values (the project's
// studioProVersion, else the .mpr's own). openAs: the spelling Studio Pro has the app open under; by default read from
// the running Studio Pro. noteOnly: the commit goes through vc_commit: gaps are notes.
export function checkPrivateConstants({ mpr, version, file, decrypt, openAs, noteOnly = false } = {}) {
  try {
    if (!mpr || !fs.existsSync(mpr)) return { checked: false, reason: `no app file at ${mpr}` };
    const v = version || savedBy(mpr);
    if (!v) return { checked: false, reason: "no Studio Pro version to read the private values of (studioProVersion in .claude/mendix-project.json)" };
    const configs = readConfigurations(mpr);
    const stored = readStored(v, mpr, file === undefined ? {} : { file });
    const look = openAs === undefined ? openSpellingInfo(mpr) : { spelling: openAs, note: null };
    const result = judge(configs, stored, { ...(decrypt ? { decrypt } : {}), openAs: look.spelling });
    if (look.note) result.notes.unshift(look.note);
    const lines = describe(result, { version: v, mpr });
    const refuse = result.missing.length > 0 && !noteOnly;
    return { checked: true, version: v, ...result, refuse, lines: result.missing.length && noteOnly ? asNotes(lines) : lines };
  } catch (e) { return { checked: false, reason: String(e.message).split("\n")[0] }; }
}

// The Studio Pro version that last saved the .mpr (its _MetaData), or null
export function savedBy(mpr) {
  try {
    const db = new DatabaseSync(mpr, { readOnly: true });
    try { return db.prepare("SELECT _ProductVersion v FROM _MetaData").get()?.v ?? null; } finally { db.close(); }
  } catch { return null; }
}

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const done = (code, r, text) => { console.log(json ? JSON.stringify(r) : text); process.exit(code); };
  const cantCheck = (reason) => done(2, { checked: false, reason }, `couldn't check the private constants: ${reason}`);
  try {
    let ws = process.cwd();
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--json") continue;
      if (args[i] === "--workspace" && args[i + 1] && !args[i + 1].startsWith("--")) { ws = args[++i]; continue; }
      cantCheck(`usage: node private-constants.mjs [--workspace <dir>] [--json] (not ${JSON.stringify(args[i])}${args[i] === "--workspace" ? " without a folder" : ""})`);
    }
    if (!fs.existsSync(ws)) cantCheck(`no folder ${ws}`);
    for (let d = path.resolve(ws); ; d = path.dirname(d)) {
      if (fs.existsSync(path.join(d, ".claude", "mendix-project.json"))) { ws = d; break; }
      if (path.dirname(d) === d) break;
    }
    const { readSettings } = await import("./settings.mjs");
    const project = readSettings(ws);
    if (!project || project.error) cantCheck(`no readable .claude/mendix-project.json at or above ${ws}`);
    const r = checkPrivateConstants({ mpr: project.mprPath, version: project.studioProVersion });
    if (!r.checked) cantCheck(r.reason);
    done(r.missing.length ? 1 : 0,
      { checked: true, version: r.version, config: r.config, uncertain: r.uncertain, missing: r.missing, ok: r.ok, notes: r.lines.filter((l) => /^note:/.test(l)), lines: r.lines },
      r.lines.join("\n"));
  } catch (e) { cantCheck(`the check failed: ${String(e?.message ?? e).split("\n")[0]}`); }
}
