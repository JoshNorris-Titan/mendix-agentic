// Proves which app the Studio Pro connection is serving, from outside the app: nothing is
// written into the checkout. Three facts, each checked on its own:
//
//   1. The checkout is open: its .mpr lock names a live Studio Pro process.
//   2. The connection port belongs to that same process (the operating system says which
//      process listens on the port). A Studio Pro reopened on another app answers just as
//      confidently on the same port, so this is the fact that ties the port to this checkout.
//   3. Optional, from the project's settings: the app's modules include `identity.modules`,
//      and a marker file the project already keeps inside the app (`identity.marker`) holds the
//      expected text. Both are read over the connection; nothing is written.
//
// Windows only for (2): netstat and tasklist. Elsewhere (2) reports "unknown".
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export function mprPath(checkoutDir, mpr) {
  if (mpr) return path.join(checkoutDir, mpr);
  try {
    const n = fs.readdirSync(checkoutDir).find((f) => f.toLowerCase().endsWith(".mpr"));
    return n ? path.join(checkoutDir, n) : null;
  } catch {
    return null;
  }
}

// The PID in the checkout's .mpr.lock, or null when the app isn't open.
export function lockOwner(checkoutDir, mpr) {
  const file = mprPath(checkoutDir, mpr);
  const candidates = [];
  if (file) candidates.push(file + ".lock");
  try {
    for (const f of fs.readdirSync(checkoutDir)) if (/\.mpr.*\.lock$/i.test(f)) candidates.push(path.join(checkoutDir, f));
  } catch {}
  for (const c of candidates) {
    try {
      const raw = fs.readFileSync(c, "utf8").replace(/^﻿/, "");
      const pid = Number(JSON.parse(raw).ProcessId);
      if (pid) return pid;
    } catch {}
  }
  return null;
}

// netstat -ano output -> the PID listening on `port`, on IPv4 or IPv6 ("[::]:7796"), or null. Exported for tests.
export function parseNetstat(text, port) {
  for (const line of String(text).split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols[0] !== "TCP" || cols.length < 5) continue;
    if (!/LISTEN/i.test(cols[3])) continue;
    if (!cols[1].endsWith(`:${port}`)) continue;
    const pid = Number(cols[4]);
    if (pid) return pid;
  }
  return null;
}

// Studio Pro serves the connection through Windows' HTTP listener (http.sys), so netstat
// names pid 4 (System) for the port. The listener's own table names the real process:
// `netsh http show servicestate view=requestq` lists each request queue with its processes
// and URLs, and needs no admin rights. Exported for tests.
export function parseRequestQueues(text, port) {
  // 11.12/11.15 register "HTTP://LOCALHOST:7796/MCP/"; 11.17 adds the address after the port:
  // "HTTP://127.0.0.1:7800:127.0.0.1/MCP/" and "HTTP://[::1]:7800:[::1]/MCP/"
  const want = new RegExp(`^HTTPS?://[^/\\s]*?:${port}(:[^/\\s]*)?/`, "i");
  for (const block of String(text).split(/^Request queue name:/m)) {
    const urls = [...block.matchAll(/^\s+(HTTPS?:\/\/\S+)/gim)].map((m) => m[1]);
    if (!urls.some((u) => want.test(u))) continue;
    const pid = Number((block.match(/^\s+ID:\s*(\d+),\s*image:/m) || [])[1]);
    if (pid) return pid;
  }
  return null;
}

// Every process's MCP ports from the same listener table: { "<pid>": [port, ...] }, for each request queue with a
// .../MCP/ URL (11.12/11.15 "HTTP://LOCALHOST:7796/MCP/", 11.17 "HTTP://127.0.0.1:7800:127.0.0.1/MCP/"). Lets a launch
// check that the other Studio Pros of its version still serve on their own ports after it (SPB-049). null when the text
// isn't the table at all (no "Request queue name:" line): an error message or nothing. Exported for tests.
export function parseMcpPorts(text) {
  if (!/^Request queue name:/m.test(String(text))) return null;
  const out = {};
  for (const block of String(text).split(/^Request queue name:/m)) {
    const pid = Number((block.match(/^\s+ID:\s*(\d+),\s*image:/m) || [])[1]);
    if (!pid) continue;
    for (const m of block.matchAll(/^\s+HTTPS?:\/\/[^/\s]*?:(\d+)(?::[^/\s]*)?\/MCP\/\s*$/gim)) {
      const port = Number(m[1]);
      (out[pid] ??= []).includes(port) || out[pid].push(port);
    }
  }
  return out;
}

// The listener table can take far longer than a moment to read: netsh took about 25 s on studio-box on 2026-12-09
// (SPB-049), so which-app.mjs and a launch give it NETSH_SLOW_MS, and the pre-write hook as much of that as its budget
// spares (hooks/model-preflight.mjs netshLimit, SPB-096).
export const NETSH_SLOW_MS = 60000;
// null on any failure (a non-zero exit, a timeout: what netsh printed by then is an error or part of the table, and
// a partial table would read as "this process serves nothing"; review of SPB-049), else parseMcpPorts's result.
export function mcpPorts(run = execFileSync, timeoutMs = NETSH_SLOW_MS) {
  if (process.platform !== "win32") return null;
  try { return parseMcpPorts(run("netsh", ["http", "show", "servicestate", "view=requestq", "verbose=no"], { encoding: "utf8", timeout: timeoutMs, stdio: ["ignore", "pipe", "pipe"] })); }
  catch { return null; }
}

// timeoutMs: 8 s by default; which-app.mjs and workspace-doctor.mjs pass NETSH_SLOW_MS, the pre-write hook netshLimit.
export function portOwner(port, run = execFileSync, timeoutMs = 8000) {
  return portOwnerRead(port, run, timeoutMs).pid;
}
// portOwner's answer with how the listener table went: { pid, netshTimedOut }. netshTimedOut is true when netsh was
// stopped at timeoutMs, so a null pid then means "not known", not "nothing listening" (SPB-096).
export function portOwnerRead(port, run = execFileSync, timeoutMs = 8000) {
  if (process.platform !== "win32") return { pid: null, netshTimedOut: false };
  let netshTimedOut = false;
  try {
    const pid = parseRequestQueues(run("netsh", ["http", "show", "servicestate", "view=requestq", "verbose=no"], { encoding: "utf8", timeout: timeoutMs, stdio: ["ignore", "pipe", "pipe"] }), port);
    if (pid) return { pid, netshTimedOut };
  } catch (e) { netshTimedOut = e?.code === "ETIMEDOUT" || e?.signal === "SIGTERM"; }
  try {
    const pid = parseNetstat(run("netstat", ["-ano"], { encoding: "utf8", timeout: 8000 }), port);
    return { pid: pid && pid !== 4 ? pid : null, netshTimedOut }; // pid 4 is the HTTP listener, not a process we can name
  } catch {
    return { pid: null, netshTimedOut };
  }
}

// Image name of a PID ("studiopro.exe"), or null when no such process is running.
export function processName(pid, run = execFileSync) {
  if (!pid) return null;
  if (process.platform !== "win32") {
    try { process.kill(pid, 0); return "(running)"; } catch { return null; }
  }
  try {
    const out = run("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", timeout: 8000 });
    const m = out.match(/^"([^"]+)","(\d+)"/m);
    return m && Number(m[2]) === pid ? m[1] : null;
  } catch {
    return null;
  }
}

const isStudioPro = (name) => /^studiopro(\.exe)?$/i.test(name || "") || name === "(running)";

// project: a loaded mendix-project.json with checkoutDir. mcp: optional client from
// lib/mcp.mjs connect(), used only when the project names modules or a marker.
// Returns { status: "proven" | "wrong" | "unknown", lines: [...], lockPid, portPid }.
//   wrong   a fact contradicts this checkout: never write.
//   unknown a fact could not be read (the app isn't open, the port isn't listening).
export async function proveApp(project, { mcp = null, owner = portOwner, name = processName } = {}) {
  const lines = [];
  let wrong = false;
  let unknown = false;
  const port = project.mcpPort;
  const lockPid = lockOwner(project.checkoutDir, project.mpr);
  const lockName = name(lockPid);
  if (!lockPid) {
    lines.push(`--    ${project.checkout || "the checkout"} is not open in Studio Pro (no .mpr lock)`);
    unknown = true;
  } else if (!isStudioPro(lockName)) {
    lines.push(`--    the .mpr lock names pid ${lockPid}, which is ${lockName ? lockName : "not running"} (a stale lock)`);
    unknown = true;
  } else {
    lines.push(`ok    ${project.checkout || "the checkout"} is open in Studio Pro, pid ${lockPid}`);
  }

  // an owner may answer { unread: why } when it couldn't read the listener table (the pre-write hook's, SPB-096)
  const got = port ? owner(port) : null;
  const unread = got && typeof got === "object" ? String(got.unread || "the listener table couldn't be read") : null;   // returned as portUnread too
  const portPid = unread ? null : got;
  if (!port) {
    lines.push("--    no mcpPort in .claude/mendix-project.json");
    unknown = true;
  } else if (unread) {
    lines.push(`--    ${unread}; the app on the connection isn't proven`);
    unknown = true;
  } else if (!portPid) {
    lines.push(`--    nothing is listening on port ${port} (or it can't be read on this system)`);
    unknown = true;
  } else if (lockPid && isStudioPro(lockName) && portPid === lockPid) {
    lines.push(`ok    port ${port} is served by that same Studio Pro`);
  } else {
    const portName = name(portPid);
    if (isStudioPro(portName)) {
      // A Studio Pro answers on the port, and it is not the one holding this checkout.
      lines.push(`WRONG port ${port} is served by Studio Pro pid ${portPid}, which does not have this checkout open${lockPid && isStudioPro(lockName) ? ` (it is open in pid ${lockPid})` : ""}: the connection is another app`);
      wrong = true;
    } else {
      lines.push(`--    port ${port} is served by pid ${portPid} (${portName || "not running"}), not by Studio Pro`);
      unknown = true;
    }
  }

  const id = project.identity || {};
  const wantModules = Array.isArray(id.modules) ? id.modules : [];
  const marker = id.marker && id.marker.path ? id.marker : null;
  if ((wantModules.length || marker) && !mcp) {
    lines.push("--    module or marker check skipped: no connection");
    unknown = true;
  }
  if (mcp && wantModules.length) {
    try {
      const text = await mcp.call("list_modules", {});
      const missing = wantModules.filter((m) => !new RegExp(`(^|[^A-Za-z0-9_])${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9_]|$)`).test(text));
      if (missing.length) {
        lines.push(`WRONG the connection's app has no module ${missing.join(", ")}`);
        wrong = true;
      } else lines.push(`ok    the app has ${wantModules.join(", ")}`);
    } catch (e) {
      lines.push(`--    list_modules failed: ${e.message.split("\n")[0]}`);
      unknown = true;
    }
  }
  if (mcp && marker) {
    try {
      const text = await mcp.call("read_file", { path: marker.path });
      if (marker.contains && !text.includes(marker.contains)) {
        lines.push(`WRONG ${marker.path} does not say "${marker.contains}"`);
        wrong = true;
      } else lines.push(`ok    ${marker.path} says "${marker.contains || "(present)"}"`);
    } catch (e) {
      lines.push(`WRONG marker ${marker.path} could not be read: ${e.message.split("\n")[0]}`);
      wrong = true;
    }
  }
  return { status: wrong ? "wrong" : unknown ? "unknown" : "proven", lines, lockPid, portPid, portUnread: !!unread };
}
