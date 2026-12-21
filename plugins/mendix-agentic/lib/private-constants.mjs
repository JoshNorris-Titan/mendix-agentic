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
//     a Windows DPAPI blob (CurrentUser). A blob made by another Windows user or machine (a copied Settings.sqlite, a
//     copied checkout) doesn't decrypt, and Studio Pro then counts the value as missing: what spb-072-proof showed on
//     box 2, where both stored values failed to decrypt. The same entry holds ActiveConfigurationID, the configuration
//     Studio Pro runs and checks ("" until one is picked: then the first configuration).
// Studio Pro keys the entry by the path it was opened with, and one app can have several entries (C:\a\App.mpr and
// C:/a/App.mpr); every entry for the same file is read, and a value in any of them counts.
//
// Read-only throughout. A value is never printed, logged or returned: only whether it is there and can be read.
//
//   node lib/private-constants.mjs [--workspace <dir>] [--json]
//     exit 0: none missing; 1: some missing (each named, with the fix); 2: couldn't check (said why)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { decode, clean } from "../skills/studio-pro-authoring/scripts/lib/bson.mjs";

const PS_TYPE = "Settings$ProjectSettings";
export const SETTINGS_SQLITE = () => path.join(process.env.LOCALAPPDATA ?? "", "Mendix", "Settings.sqlite");
export const secretKey = (config, constant) => `StudioPro.Settings.${config}.ConstantValue.${constant}`;
const samePath = (a, b) => path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase();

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
// path), each { key, active, secrets: { name: blob } }. [] when it has none, or no row for the version.
export function readStored(version, mpr, { file = SETTINGS_SQLITE() } = {}) {
  if (!fs.existsSync(file)) return [];
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA query_only = ON");
    const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(version);
    if (!row) return [];
    const all = JSON.parse(row.Settings).ProjectSpecificSettings ?? {};
    return Object.entries(all).filter(([k]) => samePath(k, mpr))
      .map(([key, s]) => ({ key, active: s?.ActiveConfigurationID || "", secrets: s?.Secrets && typeof s.Secrets === "object" ? s.Secrets : {} }));
  } finally { db.close(); }
}

// Whether each DPAPI blob decrypts for this Windows user: "ok", "empty" (decrypts to nothing) or "bad". Through one
// PowerShell call; the blobs go in on stdin and only those words come back, never a value. Off Windows: "unknown".
export function dpapiStates(blobs) {
  if (!blobs.length) return [];
  if (process.platform !== "win32") return blobs.map(() => "unknown");
  const script = "Add-Type -AssemblyName System.Security; $in = [Console]::In.ReadToEnd() -split \"`n\" | Where-Object { $_.Trim() }; " +
    "foreach ($l in $in) { try { $b = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($l.Trim()), $null, 'CurrentUser'); if ($b.Length -gt 0) { 'ok' } else { 'empty' } } catch { 'bad' } }";
  try {
    const out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { input: blobs.join("\n"), encoding: "utf8", timeout: 30000, stdio: ["pipe", "pipe", "ignore"] });
    const words = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return words.length === blobs.length ? words : blobs.map(() => "unknown");
  } catch { return blobs.map(() => "unknown"); }
}

// The check itself, from what was read: { config, assumedActive, missing: [{ constant, why }], ok: [constant],
// partial: [{ constant, under: [entry key] }] }.
// why: "none" (no value stored on this machine), "unreadable" (stored, but this Windows user can't decrypt it: made
// on another machine or by another user), "empty" (stored, empty). A blob that couldn't be tested counts as there.
export function judge(configs, stored, { decrypt = dpapiStates } = {}) {
  if (!configs.length) return { config: null, assumedActive: false, missing: [], ok: [], partial: [] };
  const picked = stored.map((s) => s.active).find((id) => id && configs.some((c) => c.id === id));
  const config = picked ? configs.find((c) => c.id === picked) : configs[0];
  const missing = [], ok = [], partial = [];
  for (const constant of config.privates) {
    const held = stored.filter((s) => typeof s.secrets[secretKey(config.name, constant)] === "string" && s.secrets[secretKey(config.name, constant)]);
    if (!held.length) { missing.push({ constant, why: "none" }); continue; }
    const states = decrypt(held.map((s) => s.secrets[secretKey(config.name, constant)]));
    const good = held.filter((_, i) => states[i] === "ok" || states[i] === "unknown");
    if (!good.length) { missing.push({ constant, why: states.includes("empty") ? "empty" : "unreadable" }); continue; }
    ok.push(constant);
    // Studio Pro keeps one entry per spelling of the path it was opened by; a value under only some of them is a note
    if (good.length < stored.length) partial.push({ constant, under: good.map((s) => s.key) });
  }
  return { config: config.name, assumedActive: !picked, missing, ok, partial };
}

const WHY = {
  none: "no value is stored for it on this machine",
  unreadable: "a value is stored, but this Windows user can't read it (it was set on another machine or by another user, e.g. a copied checkout or Settings.sqlite)",
  empty: "the value stored for it is empty",
};

// The report: lines naming each missing constant and the fix.
export function describe(result, { version, mpr } = {}) {
  const notes = (result.partial ?? []).map((p) => `  note: ${p.constant}'s value is stored only under ${p.under.join(", ")}; Studio Pro keeps its settings per spelling of the app's path, so opened by another spelling it may count the value as missing`);
  if (!result.missing.length) return [`private constants: every private constant in configuration '${result.config ?? "(none)"}' has a value on this machine${result.ok.length ? ` (${result.ok.join(", ")})` : ""}`, ...notes];
  const lines = [`PRIVATE CONSTANTS WITHOUT A VALUE in the active run configuration '${result.config}'${result.assumedActive ? " (Studio Pro has no active configuration recorded for this app, so its first one)" : ""}. Studio Pro counts each as an error (CE7159 \"private constant values that require a value to be entered\") and refuses the commit with \"the app has errors\", though mx check and check-all.mjs show 0:`];
  for (const m of result.missing) lines.push(`  - ${m.constant}: ${WHY[m.why]}`);
  lines.push(`How to fix: in Studio Pro${version ? ` ${version}` : ""}, App > Settings > Configurations > '${result.config}' > Edit > Constants: select each constant above, Edit, and enter its value under Private (only Josh has the real values; this machine keeps them outside the model and git). On a proof copy or the throwaway, the hands-off private-value.ps1 sets one from a value file (skills/autonomous/scripts/private-value.ps1 -Constant <Module.Constant> -ValueFile <path>). If the constant shouldn't be private in this configuration, change its override to a shared value or remove it there, as a model change. Then commit again.`);
  lines.push(...notes);
  if (mpr) lines.push(`(read from ${mpr} as last saved, and Studio Pro's settings on this machine; values are never shown)`);
  return lines;
}

// One call for the callers (vc.mjs, lib/direct-vc.mjs; synchronous, so a hook can use it): { checked, missing, lines } or { checked: false, reason }.
// version: the Studio Pro version whose settings hold the values (the project's studioProVersion, else the .mpr's own).
export function checkPrivateConstants({ mpr, version, file, decrypt } = {}) {
  try {
    if (!mpr || !fs.existsSync(mpr)) return { checked: false, reason: `no app file at ${mpr}` };
    const v = version || savedBy(mpr);
    if (!v) return { checked: false, reason: "no Studio Pro version to read the private values of (studioProVersion in .claude/mendix-project.json)" };
    const configs = readConfigurations(mpr);
    const stored = readStored(v, mpr, { file });
    const result = judge(configs, stored, decrypt ? { decrypt } : {});
    return { checked: true, version: v, ...result, lines: describe(result, { version: v, mpr }) };
  } catch (e) { return { checked: false, reason: e.message }; }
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
  const { readSettings } = await import("./settings.mjs");
  const args = process.argv.slice(2);
  const wi = args.indexOf("--workspace");
  let ws = wi >= 0 ? args[wi + 1] : process.cwd();
  for (let d = path.resolve(ws); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, ".claude", "mendix-project.json"))) { ws = d; break; }
    if (path.dirname(d) === d) break;
  }
  const project = readSettings(ws);
  if (!project || project.error) { console.log(`couldn't check: no readable .claude/mendix-project.json at ${ws}`); process.exit(2); }
  const r = checkPrivateConstants({ mpr: project.mprPath, version: project.studioProVersion });
  if (args.includes("--json")) console.log(JSON.stringify(r.checked ? { checked: true, version: r.version, config: r.config, assumedActive: r.assumedActive, missing: r.missing, ok: r.ok, partial: r.partial } : r));
  else console.log(r.checked ? r.lines.join("\n") : `couldn't check the private constants: ${r.reason}`);
  process.exit(!r.checked ? 2 : r.missing.length ? 1 : 0);
}
