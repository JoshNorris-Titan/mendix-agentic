// Part of pre-write.mjs (PreToolUse on Studio Pro write tools, a Marketplace install included); runs on its own
// too, for the tests. Two jobs, both read-only:
//
// 1. Before the session's first write (again if Studio Pro restarts):
//    - the port the session really talks to (.mcp.json's mendix URL) must be mcpPort, and be
//      served by the Studio Pro holding this checkout (studio-pro-authoring/scripts/lib/
//      app-identity.mjs). Another app is refused.
//    - the checkout must be the current version of the app (lib/checkout.mjs). Behind the
//      server: refused.
//      Server unreachable: Josh is asked on each write until one he allowed lands
//      (after-tool.mjs marks it), so a "no" is never taken as a "yes" later.
// 2. Before every page write (pg_patch_page): read the page and keep it as the before-value
//    record in .claude/state/pages/, with who could see each widget in the last build. Undo in
//    Studio Pro does not cover a connection write, so this record is the way back.
//    after-page-write.mjs compares against it once the write is done.
//
// The whole hook runs on a time budget below its 90 s limit; running out ends in a question to
// Josh, never in a write that went ahead unchecked. Set "preflight": { "enabled": false } to
// switch both jobs off.
//
// preflight(event) → { decision?, reason?, context? } or null.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, answer, isMain, connectionPort, MCP_PREFIX, SCRIPTS } from "./lib.mjs";
import { proveApp, lockOwner, portOwnerRead, NETSH_SLOW_MS } from "../skills/studio-pro-authoring/scripts/lib/app-identity.mjs";
import { checkoutCurrent, describe, branchWarning } from "../skills/studio-pro-authoring/scripts/lib/checkout.mjs";
import { connect } from "../skills/studio-pro-authoring/scripts/lib/mcp.mjs";
import { extractFacts, gridStyling } from "../skills/studio-pro-authoring/scripts/lib/page-facts.mjs";
import { scanGates, buildTime } from "../skills/studio-pro-authoring/scripts/lib/role-gates.mjs";

const BUDGET_MS = 75000;
// SPB-096. Which process serves the MCP port comes from Windows' listener table (netsh), which took 9 to 25 s on
// studio-box; the 8 s a hook used to give it reported "nothing is listening" there. That read and the checkout's git
// calls block, so the budget timer above can't cut them short. They run against a hard deadline instead, HARD_MS after
// the hook's process started (not after preflight() is called: pre-write.mjs runs node's start-up and before-write.mjs's
// `git stash create`, up to 20 s, first), which keeps HARD_MARGIN_MS under the hook's 90 s limit in hooks.json:
//   - netsh gets what is left once the blocking steps after it are set aside: PORT_AFTER_MS (netstat's fallback 8 s and
//     the port owner's tasklist 8 s, in proveApp) and CHECKOUT_MIN_MS (room for the checkout's ls-remote). At most
//     NETSH_SLOW_MS; 49 s when started at once. Under a second left: the table isn't read at all. Not read, or read
//     too slowly, the proof says so and that the app isn't proven ("unknown", which only notes, never refuses), never
//     that nothing is listening.
//   - the checkout check (checkoutCurrent's `deadline`) cuts each git call to the time left and skips one with under a
//     second left; that counts as "couldn't ask the server", so Josh is asked, never refused.
// worstCaseMs(e) is the longest the blocking steps can run for a read that starts e ms in.
export const HARD_MARGIN_MS = 5000;
export const HARD_MS = 85000;
export const PORT_AFTER_MS = 16000;
export const CHECKOUT_MIN_MS = 20000;
// checkoutCurrent with no deadline: two rev-parse, status, merge-base, rev-list at 8 s each, ls-remote at 20 s
export const CHECKOUT_WORST_MS = 5 * 8000 + 20000;
export const netshLimit = (elapsedMs) => {
  const ms = Math.min(NETSH_SLOW_MS, HARD_MS - elapsedMs - PORT_AFTER_MS - CHECKOUT_MIN_MS);
  return ms >= 1000 ? ms : 0;
};
export function worstCaseMs(elapsedMs) {
  const limit = netshLimit(elapsedMs);
  const afterPort = elapsedMs + (limit ? limit + PORT_AFTER_MS : 0);
  // the checkout's calls end by the deadline; none starts with under a second left
  return afterPort + Math.min(CHECKOUT_WORST_MS, Math.max(0, HARD_MS - afterPort));
}
// the limit is worked out when the read starts, so time spent before it (an MCP connect, the lock's tasklist) comes off.
// Returns a pid, null (nothing listens), or { unread } when the table wasn't read or ran out of time (proveApp says so).
export const ownerWithin = (started, read = portOwnerRead) => (port) => {
  const limit = netshLimit(Date.now() - started);
  if (!limit) return { unread: `the listener table wasn't read: the pre-write check had too little time left for it, so which process serves port ${port} isn't proven` };
  const r = read(port, undefined, limit);
  if (r.pid) return r.pid;
  if (r.netshTimedOut) return { unread: `reading the listener table ran out of time (${Math.round(limit / 1000)} s), so which process serves port ${port} isn't proven` };
  return null;
};
// When the hook's process started: the deadline and the budget count from here (a direct call, as in the tests, from
// the call itself).
export const processStartedAt = () => Date.now() - Math.round(process.uptime() * 1000);

export async function preflight(event, { startedAt = Date.now() } = {}) {
  const started = startedAt;
  const overBudget = () => Date.now() - started > BUDGET_MS;
  if (!String(event.tool_name || "").startsWith(MCP_PREFIX)) return null;
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (!project) return null;
  const tool = String(event.tool_name || "").replace(MCP_PREFIX, "");
  const input = event.tool_input || {};
  // execute_handler is matched for a Marketplace install only; other handlers change nothing.
  // (install_marketplace_module, the direct tool on older versions, always counts.)
  if (tool === "execute_handler" && String(input.name || "").toLowerCase() !== "install_marketplace_module") return null;
  const session = event.session_id || "none";

  let answered = false;
  let result = null;
  const decide = (decision, reason, context) => {
    if (answered) return;
    answered = true;
    result = { decision, reason, context };
  };

  let timer;
  const outOfTime = new Promise((resolve) => {
    timer = setTimeout(() => {
      decide("ask", "The suite's pre-write check (which app, is the checkout current, the page's before-record) did not finish in time, so this write is unchecked. Write anyway?");
      resolve();
    }, Math.max(0, BUDGET_MS - (Date.now() - started)));
  });

  const stateFile = path.join(stateDir(dir), "preflight.json");
  let state = {};
  try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch {}
  const save = () => { try { fs.writeFileSync(stateFile, JSON.stringify(state, null, 2)); } catch {} };

  let mcp = null;
  const client = async () => {
    if (!mcp && project.mcpPort) mcp = await connect(project.mcpPort, { timeoutMs: 30000 });
    return mcp;
  };

  async function main() {
    const notes = [];
    let pendingAsk = null; // asked after the page's before-record is kept, so an allowed write has one
    const lockPid = lockOwner(project.checkoutDir, project.mpr);
    if (state.session !== session || state.lockPid !== lockPid || !state.proven) {
      // The port Claude's connection really uses must be the one the proof checks.
      const used = connectionPort(dir);
      if (used && project.mcpPort && used !== project.mcpPort) {
        decide("deny", `.mcp.json sends this session's connection to port ${used}, but .claude/mendix-project.json says mcpPort ${project.mcpPort}. Which app port ${used} serves can't be proven against this checkout. Make the two agree (and restart the session), then retry. Check with: node "${path.join(SCRIPTS, "workspace-doctor.mjs")}"`);
        return;
      }
      const id = project.identity || {};
      const needsMcp = (Array.isArray(id.modules) && id.modules.length) || (id.marker && id.marker.path);
      let conn = null;
      if (needsMcp) { try { conn = await client(); } catch {} }
      // netsh and the checkout run against the hook's hard deadline (HARD_MS, SPB-096)
      const proof = await proveApp(project, { mcp: conn, owner: ownerWithin(started) });
      if (proof.status === "wrong") {
        decide("deny", `This connection is not ${project.name || "this workspace's app"}:\n${proof.lines.join("\n")}\nOpen the right app in Studio Pro (or fix mcpPort in .claude/mendix-project.json) before writing. Check with: node "${path.join(SCRIPTS, "which-app.mjs")}"`);
        return;
      }
      if (proof.status === "unknown") notes.push(`Which app the connection serves is not fully proven: ${proof.lines.filter((l) => !l.startsWith("ok")).join("; ")}.`);

      const cur = checkoutCurrent(project.checkoutDir, { timeout: 20000, branch: "main", deadline: started + HARD_MS });
      if (cur.status === "behind") {
        decide("deny", `${describe(cur)}\nStop and tell Josh (# Next Steps): he updates from Studio Pro, then the write is retried.`);
        return;
      } else if (cur.status === "unreachable") {
        if (state.unreachableAllowed !== session) {
          // Asked on every write until one Josh allowed has landed (after-tool.mjs records that).
          state = { ...state, askedToolUseId: event.tool_use_id || null, askedSession: session };
          save();
          pendingAsk = `The checkout is not proven current: ${cur.detail || "the server couldn't be asked"}. Write anyway?`;
        } else notes.push(`Josh allowed writing to a checkout not proven current (${cur.detail}). Say so in the build report.`);
      }
      // A checkout on another branch than the project's only warns: the write may be meant.
      if (cur.wrongBranch && cur.status !== "behind") notes.push(`Warning: ${branchWarning(cur.branch, cur.expected)} Say so in the build report.`);
      if (!pendingAsk) {
        state = { ...state, session, lockPid, proven: proof.status, current: cur.status, at: new Date().toISOString(), lines: [...proof.lines, describe(cur)] };
        save();
      }
    }
    // The git and process checks run synchronously, so the timer can't interrupt them: check here.
    if (overBudget()) {
      decide("ask", "The suite's pre-write check (which app, is the checkout current) took too long to be trusted, so this write is unchecked. Write anyway?");
      return;
    }

    if (tool === "pg_patch_page" && input.moduleName && input.pageName) {
      const name = `${input.moduleName}.${input.pageName}`;
      const pagesDir = path.join(stateDir(dir), "pages", name);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const record = { page: name, at: new Date().toISOString(), toolUseId: event.tool_use_id || null, patches: input.patches || [], before: null, beforeError: null };
      try {
        const conn = await client();
        const text = await conn.call("pg_read_page", { moduleName: input.moduleName, pageName: input.pageName, depth: 200 });
        if (/^(ERROR|Error)/.test(text) || /not found|does not exist/i.test(text.slice(0, 200))) record.beforeError = text.slice(0, 300);
        else record.before = JSON.parse(text);
      } catch (e) {
        record.beforeError = e.message.split("\n")[0];
      }
      const built = buildTime(project.checkoutDir);
      record.build = { at: built ? new Date(built).toISOString() : null, gates: built ? scanGates(project.checkoutDir, [name])[name] : null };
      try {
        fs.mkdirSync(pagesDir, { recursive: true });
        fs.writeFileSync(path.join(pagesDir, `${stamp}.json`), JSON.stringify(record));
      } catch (e) {
        notes.push(`The before-record of ${name} could not be written (${e.message}).`);
      }
      if (record.before) {
        const grid = gridStyling(extractFacts(record.before));
        if (grid.length) {
          notes.push(`${name} has a Data grid 2 with design properties inside it, which the connection can't write back and a write to this page can strip: ${grid.map((g) => `${g.widget} {${Object.entries(g.designProperties).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ")}}`).join("; ")}. After the write, any of these that are gone go on Josh's list to set by hand.`);
        }
      } else if (record.beforeError && !/not found|does not exist|unknown/i.test(record.beforeError)) {
        notes.push(`No before-record of ${name}: the page could not be read (${record.beforeError}). A revert of this write will need git.`);
      }
    }

    if (pendingAsk) {
      decide("ask", pendingAsk, notes.join(" ") || undefined);
      return;
    }
    if (overBudget()) {
      decide("ask", "The suite's pre-write check took too long to be trusted, so this write is unchecked. Write anyway?");
      return;
    }
    if (notes.length && !answered) {
      answered = true;
      result = { context: notes.join(" ") };
    }
  }

  await Promise.race([
    main().catch((e) => decide("ask", `The suite's pre-write check failed (${e.message.split("\n")[0]}), so this write is unchecked. Write anyway?`)),
    outOfTime,
  ]);
  clearTimeout(timer);
  return result;
}

if (isMain(import.meta.url)) {
  const event = readEvent();
  if (event) answer(projectDir(event), event, await preflight(event, { startedAt: processStartedAt() }));
  process.exit(0);
}
