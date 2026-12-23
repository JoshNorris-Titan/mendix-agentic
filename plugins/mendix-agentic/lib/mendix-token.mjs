// Josh's one Mendix personal access token for this machine (SPB-265): kept encrypted for the Windows user, used by every
// project's cloud and Portal skills, never printed, never on a command line, never in a file of the project's.
//
// Where a token is looked for, in order:
//   1. the encrypted copy, %LOCALAPPDATA%\mendix-agentic\mendix.token (Windows' own per-user encryption, as
//      marketplace-update has kept its token since SPB-191; a copy of the file is useless to another user or machine)
//   2. MENDIX_PAT in the process, 3. MENDIX_PAT in the Windows user environment: where suites before 3.1.0 kept it.
// With a stand-in named for tests (MENDIX_CLOUD_V4 / _V1, MENDIX_PORTAL_TEST) only the process's MENDIX_PAT counts, so
// the real token is never sent to one.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { decodeText } from "./settings.mjs";

export const localDir = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local"), "mendix-agentic");
export const tokenFile = () => path.join(localDir(), "mendix.token");
const PORTAL = fileURLToPath(new URL("../skills/portal-access/scripts/portal.mjs", import.meta.url));

export const NO_TOKEN_MESSAGE =
  `NO-TOKEN: no Mendix token is stored on this machine. Josh creates a personal access token (https://user-settings.mendix.com > Developer Settings > Personal Access Tokens), saves it in a text file, then runs: node "${PORTAL}" token store "<that file>". It is never pasted into the chat.`;

const powershell = (script, { input, env } = {}) => {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", input, env: { ...process.env, ...env }, windowsHide: true });
  if (r.error || r.status !== 0) throw new Error("Windows could not encrypt or decrypt the token");   // never PowerShell's own words: they can quote what it was given
  return r.stdout.trim();
};
/** Encrypts `token` for this Windows user into `file`, once the new copy has been read back. The token goes in on stdin. */
export function encryptTo(file, token) {
  if (process.platform !== "win32") throw new Error("the encrypted token store needs Windows");
  const enc = powershell("$t=[Console]::In.ReadToEnd().Trim();ConvertTo-SecureString $t -AsPlainText -Force|ConvertFrom-SecureString", { input: token });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, enc);
    if (decryptFrom(tmp) !== token) throw new Error("the encrypted copy doesn't read back, so nothing was stored; an earlier copy is untouched");
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}
/** The token in an encrypted file, or null when there is no such file. Throws when it can't be decrypted. */
export function decryptFrom(file) {
  if (!fs.existsSync(file)) return null;
  const t = powershell("$s=(Get-Content -LiteralPath $env:MX_TOKEN_FILE -Raw).Trim()|ConvertTo-SecureString -ErrorAction Stop;$b=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b)}", { env: { MX_TOKEN_FILE: file } });
  return t || null;
}
/** The token in a text file: the file must hold the token and nothing else. */
export function tokenInTextFile(file) {
  if (!file || !fs.existsSync(file)) throw new Error(`no such file: ${file}`);
  const t = decodeText(fs.readFileSync(file)).replace(/^\uFEFF/, "").trim();   // Notepad's UTF-16 too
  if (!/^[\x21-\x7e]+$/.test(t)) throw new Error("that file should hold the token and nothing else");
  return t;
}
/** MENDIX_PAT in the Windows user environment, or null. */
export function windowsSetting() {
  if (process.platform !== "win32") return null;
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Environment", "/v", "MENDIX_PAT"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.match(/MENDIX_PAT\s+REG_\w+\s+(\S+)/)?.[1] ?? null;
  } catch { return null; }
}
const standIn = (env) => !!(env.MENDIX_CLOUD_V4 || env.MENDIX_CLOUD_V1 || env.MENDIX_PORTAL_TEST);

const passedOver = (broken, t) => { if (broken) console.error("NOTE: the encrypted Mendix token can't be read, so MENDIX_PAT is used. Store it again: portal-access, token store."); return t; };
/** The token to use, or null. An encrypted copy that can't be read is passed over only when another copy exists. */
export function readToken(env = process.env, { setting = windowsSetting } = {}) {
  const own = env === process.env && !standIn(env);
  let broken = null;
  if (own) { try { const t = decryptFrom(tokenFile()); if (t) return t; } catch (e) { broken = e; } }
  if (env.MENDIX_PAT && env.MENDIX_PAT.trim()) return passedOver(broken, env.MENDIX_PAT.trim());
  const w = own ? setting() : null;
  if (w) return passedOver(broken, w);
  if (broken) { const e = new Error(NO_TOKEN_MESSAGE.replace("no Mendix token is stored on this machine.", "the encrypted Mendix token on this machine can't be decrypted, so it has to be stored again.")); e.code = "NO-TOKEN"; throw e; }
  return null;
}
