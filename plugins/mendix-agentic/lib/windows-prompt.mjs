// Whether a Windows question is open on the screen, for the checks made before any work (SPB-273): session start and
// workspace-doctor.mjs. The looking is windows-prompt.ps1's (skills/autonomous/scripts); this only runs it. Presses nothing.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "autonomous", "scripts", "windows-prompt.ps1");

// { blocked: its BLOCKED-BY-PROMPT line or null, note: the programs Windows would ask about or null, error: or null }
export function checkPrompt({ spawn = spawnSync, platform = process.platform, timeout = 20000 } = {}) {
  if (platform !== "win32") return { blocked: null, note: null, error: null };
  const r = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, "-Action", "check"], { encoding: "utf8", timeout, windowsHide: true });
  const lines = String(r.stdout || "").split(/\r?\n/).map((l) => l.trim());
  const blocked = lines.find((l) => l.startsWith("BLOCKED-BY-PROMPT: ")) ?? null;
  const clear = lines.some((l) => l.startsWith("clear: "));
  const error = blocked || clear ? null : (r.error && r.error.message) || String(r.stderr || "").trim().split(/\r?\n/)[0] || `exit ${r.status}`;
  return { blocked, note: lines.find((l) => l.startsWith("note: "))?.slice(6) ?? null, error };
}

// For session start, which must stay quick: PowerShell runs only when the program that shows these questions is running
export function promptAtStart({ spawn = spawnSync, platform = process.platform } = {}) {
  if (platform !== "win32") return null;
  try {
    const t = spawn("tasklist.exe", ["/fi", "imagename eq PickerHost.exe", "/nh", "/fo", "csv"], { encoding: "utf8", timeout: 5000, windowsHide: true });
    if (!/PickerHost/i.test(String(t.stdout || ""))) return null;
    return checkPrompt({ spawn, platform, timeout: 10000 }).blocked;
  } catch { return null; }
}
