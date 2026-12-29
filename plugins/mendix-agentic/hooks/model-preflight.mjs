// Part of pre-write.mjs (PreToolUse on Studio Pro write tools, a Marketplace install included); runs on its own
// too, for the tests. Two jobs, both read-only:
//
// 1. Before the session's first write (again if Studio Pro restarts):
//    - the port the session really talks to (.mcp.json's mendix URL) must be mcpPort, and be
//      served by the Studio Pro holding this checkout (studio-pro-authoring/scripts/lib/
//      app-identity.mjs). Another app is refused.
//    - the checkout must be the current version of the app (lib/checkout.mjs). Behind the
//      server: refused.
//      Server unreachable: refused until Josh types a yes (lib/portal-yes.mjs, SPB-282). It covers the
//      rest of this session's writes, a builder's too, while this same Studio Pro is open. In a hands-off
//      run and in a session a program started there is nobody to type it, so it stays refused.
// 2. Before every page write (pg_patch_page, ped_update_document on a page, or a script that updates or deletes a page): read each page and keep it as
//    the before-value record in .claude/state/pages/, with who could see each widget in the last build. Undo in
//    Studio Pro does not cover a connection write, so this record is the way back.
//    after-page-write.mjs compares against it once the write is done. A script whose page can't be told from it is
//    refused, with how to write it. So is a call that would drop a language of the page's title (page-title.mjs).
//
// The whole hook runs on a time budget below its 90 s limit; running out, or a check that fails, ends in a refusal
// that says to try once more, never in a write that went ahead unchecked. Set "preflight": { "enabled": false } to
// switch both jobs off.
//
// preflight(event) → { decision?, reason?, context?, show?, waiting? } or null (lib.mjs, answer).
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, answer, isMain, handlerWrites, pagesChanged, connectionPort, MCP_PREFIX, SCRIPTS } from "./lib.mjs";
import { proveApp, lockOwner, portOwnerRead, NETSH_SLOW_MS } from "../skills/studio-pro-authoring/scripts/lib/app-identity.mjs";
import { checkoutCurrent, describe, branchWarning } from "../skills/studio-pro-authoring/scripts/lib/checkout.mjs";
import { codeFor, planned, shown, stands, typedIn, words } from "../lib/portal-yes.mjs";
import { connect } from "../skills/studio-pro-authoring/scripts/lib/mcp.mjs";
import { noSuchPage, readOwnFor } from "../skills/studio-pro-authoring/scripts/lib/page-own.mjs";
import { asOperations, newPageTitle, scriptOperations, titleRefusal } from "../skills/studio-pro-authoring/scripts/lib/page-title.mjs";
import { wasPrinted } from "../skills/studio-pro-authoring/scripts/lib/page-printed.mjs";
import { documentsListed, results } from "../lib/lisp.mjs";
import { extractFacts, gridStyling } from "../skills/studio-pro-authoring/scripts/lib/page-facts.mjs";
import { scanGates, buildTime } from "../skills/studio-pro-authoring/scripts/lib/role-gates.mjs";

const BUDGET_MS = 75000;
const MANY_PAGES = 10;
const PORT_KEPT_MS = 5 * 60 * 1000;
/** The pid that serves `port`, when it was read less than five minutes ago and is the Studio Pro that still holds this checkout; else null.
 *  So a retry isn't refused for the same slow read again. Only that read is kept: the checkout is asked every time. */
export const keptPort = (kept, port, lockPid, now = Date.now()) =>
  kept && lockPid && kept.pid === lockPid && kept.port === port && now - kept.at >= 0 && now - kept.at < PORT_KEPT_MS ? lockPid : null;
/** What a check that failed, crashed or ran out of time answers: the write is refused, never put to Josh. */
export const unchecked = (what, next = "Try the same write once more.") => ({ decision: "deny", reason: `BLOCKED: ${what}, so nothing was written. ${next} If it is refused again, run the workspace doctor and tell Josh what it says (a subagent stops and reports it to its parent): node "${path.join(SCRIPTS, "workspace-doctor.mjs")}"` });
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
//     second left; that counts as "couldn't ask the server", so the write waits for Josh's typed yes.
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
  // execute_handler counts only when the handler changes the app (lib/handlers.mjs).
  // (install_marketplace_module, the direct tool on older versions, always counts.)
  if (tool === "execute_handler" && !handlerWrites(input.name)) return null;
  const session = event.session_id || "none";

  let answered = false;
  let result = null;
  const finish = (r) => {
    if (answered) return;
    answered = true;
    result = r;
  };
  const decide = (decision, reason) => finish({ decision, reason });

  // a script of very many pages would run out of time again: each is read before the write
  let changes = 0;
  const next = () => (changes > MANY_PAGES ? `This script changes ${changes} pages, and each is read first: split it into scripts of at most ${MANY_PAGES} pages and send them one at a time.` : undefined);

  let timer;
  const outOfTime = new Promise((resolve) => {
    timer = setTimeout(() => {
      finish(unchecked("the suite's pre-write check (which app, is the checkout current, the page's before-record) didn't finish in time", next()));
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
    const touched = pagesChanged(event.tool_name, input);
    if (touched.unclear) { decide("deny", `BLOCKED: this script changes a page, but which page can't be told from it: ${touched.unclear}. The suite keeps each page before a write and compares it after, so nothing was sent. Give each page a command of its own with its name spelled out, (update Pages$Page Module.Page ...) or (delete-document Pages$Page Module.Page); a let goes inside the update.`); return; }
    changes = touched.pages.length;
    const notes = [];
    const lockPid = lockOwner(project.checkoutDir, project.mpr);
    // Josh's yes to writing while the server can't be asked belongs to this session and this Studio Pro, and he can end it: asked every time
    const scope = `${session}|${lockPid ?? "none"}`, code = codeFor("checkout not current", path.resolve(project.checkoutDir), scope);
    let odd = "";   // why a yes that came in doesn't count
    const allowed = () => stands(event.session_id, code, { transcript: event.transcript_path, refused: (m) => (odd = `${m}\n`) });
    // an answer to the old box, or another scope's yes, doesn't carry over
    const covered = state.current !== "unreachable" || (state.unreachableAllowed === scope && allowed());
    let checked = null;   // what this check found, saved once it is known to have finished in time
    if (state.session !== session || state.lockPid !== lockPid || !state.proven || !covered) {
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
      const readPort = ownerWithin(started);
      const owner = (port) => {
        const kept = keptPort(state.port, port, lockPid);
        if (kept) return kept;
        const pid = readPort(port);
        if (lockPid && pid === lockPid) { state = { ...state, port: { port, pid, at: Date.now() } }; save(); }   // at once: the rest may run out of time
        return pid;
      };
      const proof = await proveApp(project, { mcp: conn, owner });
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
        if (!allowed()) { finish(waitForYes(event, code, project, cur.detail || "the server couldn't be asked", odd)); return; }
        notes.push(`Josh allowed writing to a checkout not proven current (${cur.detail}). Say so in the build report.`);
      }
      // A checkout on another branch than the project's only warns: the write may be meant.
      if (cur.wrongBranch && cur.status !== "behind") notes.push(`Warning: ${branchWarning(cur.branch, cur.expected)} Say so in the build report.`);
      // with the port not read, the app isn't proven: the next write checks again
      checked = { session, lockPid, proven: proof.portUnread ? null : proof.status, current: cur.status, at: new Date().toISOString(), lines: [...proof.lines, describe(cur)] };
      if (cur.status === "unreachable") checked.unreachableAllowed = scope;
    }
    // The git and process checks run synchronously, so the timer can't interrupt them: check here.
    if (overBudget()) {
      finish(unchecked("the suite's pre-write check (which app, is the checkout current) took too long to be trusted"));
      return;
    }
    if (answered) return;
    if (checked) { const { unreachableAllowed, ...rest } = state; state = { ...rest, ...checked }; save(); }

    for (const { name, deletes } of touched.pages) {
      if (answered) return;
      const [moduleName, pageName] = name.split(".");
      const pagesDir = path.join(stateDir(dir), "pages", name);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const record = { page: name, at: new Date().toISOString(), toolUseId: event.tool_use_id || null, ...(tool === "lisp_run_script" ? { script: input.script } : tool === "ped_update_document" ? { operations: input.operations || [] } : { patches: input.patches || [] }), before: null, beforeError: null };
      let text = "", kept = true;
      try {
        const conn = await client();
        text = await conn.call("pg_read_page", { moduleName, pageName, depth: 200 });
        record.before = JSON.parse(text);
      } catch (e) {
        record.beforeError = (text || e.message).slice(0, 300);
      }
      // what pg_read_page leaves out of the page, a script and ped_update_document can change too (page-own.mjs), and up to
      // 11.15 pg_patch_page the title's other languages. From 11.17 pg_patch_page changes only what pg_read_page gives.
      if (record.before) {
        try { const conn = await client(); if (tool !== "pg_patch_page" || (await conn.kind()) !== "script") record.own = await readOwnFor(conn, name); } catch (e) { record.ownError = e.message.split("\n")[0]; }
        if (deletes) { try { record.folder = documentsListed(results(await mcp.call("lisp_run_script", { script: `(find-document Pages$Page ${moduleName})` }))[0]).find((d) => d.qualifiedName === name)?.folder; } catch {} }
      }
      if (!deletes && !noSuchPage(record.beforeError)) {
        const { operations, unsure } = record.script ? scriptOperations(record.script, name, record.own) : { operations: record.operations ?? asOperations(record.patches) };
        const { refuse, lost, note } = await titleRefusal(name, operations, record.before?.title, client, { tool, full: record.own?.title, unsure });
        // the suite's own put-back may take a language out: only the very call page-guard.mjs revert printed (page-printed.mjs)
        if (refuse && !wasPrinted(stateDir(dir), input)) { decide("deny", refuse); return; }
        if (refuse) notes.push(`This is the put-back page-guard.mjs printed, so it goes through, and it ${lost ? `takes ${lost} out of the title of ${name}` : `replaces the title of ${name}, whose languages couldn't be read`}. If that was added after the printout, put it back.`);
        if (note) notes.push(note);
      } else if (!deletes && record.patches) {
        // a page this makes: up to 11.15, told by the tools the connection has (ped_delete_document came with 11.16)
        try {
          const conn = await client(), refuse = newPageTitle(name, record.patches);
          if (refuse && (await conn.kind()) !== "script" && !conn.names.includes("ped_delete_document")) { decide("deny", refuse); return; }
        } catch {}
      }
      const built = buildTime(project.checkoutDir);
      record.build = { at: built ? new Date(built).toISOString() : null, gates: built ? scanGates(project.checkoutDir, [name])[name] : null };
      try {
        fs.mkdirSync(pagesDir, { recursive: true });
        fs.writeFileSync(path.join(pagesDir, `${stamp}.json`), JSON.stringify(record));
      } catch (e) {
        kept = false;
        if (!deletes) notes.push(`The before-record of ${name} could not be written (${e.message}).`);
      }
      // a page nobody kept isn't deleted; one that isn't there is Studio Pro's to refuse
      if (deletes && !noSuchPage(record.beforeError) && !(record.before && kept)) {
        decide("deny", `BLOCKED: this script deletes ${name}, and the suite couldn't keep the page first (${record.beforeError || "its record couldn't be written"}), so nothing was sent. Read the page with pg_read_page; once that answers, send the script again. If it still can't be read, stop and tell Josh.`);
        return;
      }
      if (record.ownError) notes.push(`${name} is kept, but not its own settings that pg_read_page leaves out, such as its name, address (url) and documentation (${record.ownError}): the check after this write won't cover them.`);
      if (record.before) {
        // ped_update_document leaves these alone (tested-limits.md)
        const grid = record.operations ? [] : gridStyling(extractFacts(record.before));
        if (grid.length) {
          notes.push(`${name} has a Data grid 2 with design properties inside it, which the connection can't write back and a write to this page can strip: ${grid.map((g) => `${g.widget} {${Object.entries(g.designProperties).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ")}}`).join("; ")}. After the write, any of these that are gone go on Josh's list to set by hand.`);
        }
      } else if (!noSuchPage(record.beforeError)) {
        notes.push(`No before-record of ${name}: the page could not be read (${record.beforeError}). A revert of this write will need git.`);
      }
    }
    // layouts and snippets: the connection's page read takes pages only
    if (touched.others.length) notes.push(`No before-record of ${touched.others.map((o) => `${o.name} (${o.type})`).join(", ")}: the page check covers pages only. Read it before and after this write and compare them yourself; a revert will need git.`);

    if (overBudget()) {
      finish(unchecked("the suite's pre-write check took too long to be trusted", next()));
      return;
    }
    if (notes.length && !answered) {
      answered = true;
      result = { context: notes.join(" ") };
    }
  }

  await Promise.race([
    main().catch((e) => finish(unchecked(`the suite's pre-write check failed (${e.message.split("\n")[0]})`))),
    outOfTime,
  ]);
  clearTimeout(timer);
  return result;
}

// The checkout can't be proven current: refused, with the words that let this session's writes go ahead.
function waitForYes(event, code, project, detail, odd) {
  const what = `the checkout isn't proven current (${detail}), so nothing was written`;
  if (process.env.MENDIX_AUTONOMOUS_RUN) return { decision: "deny", reason: `BLOCKED: ${what}. In a hands-off run nobody can say yes to writing anyway: stop and report it.` };
  if (!typedIn()) return { decision: "deny", reason: `BLOCKED: ${what}. This session was started by a program, so Josh can't say yes in it.` };
  const about = { what: "writing to a checkout that isn't proven current", then: "It covers this session's writes, a builder's too, while this Studio Pro stays open, until he sends only `no` or `stop` (after Esc when you are working). Send the write again, or have the builder go on; say in the build report that the checkout wasn't proven current.", stands: true };
  if (!shown(event.session_id, code, undefined, about)) return { decision: "deny", reason: `BLOCKED: ${what}. Claude Code didn't say which session this is, so Josh's yes can't be tied to it.` };
  planned(code);
  const told = `${project.name || "This app"}: the checkout ${project.checkoutDir} can't be proven current, because ${detail}. Work on the server may be missing here, and writing now can lead to a conflict later.`;
  const next = event.agent_id
    ? `You are a subagent: stop and report this reason to your parent. The parent then sends only the very write you were refused, unchanged: that is refused too, with the words Josh has to type in the main session (they can't be passed on in a message). Once he has, your writes go through.`
    : `Check the connection first (scripts/checkout-current.mjs). To write anyway, show Josh the reason and ask him to type exactly \`${words(code)}\` as his whole message, then end your turn. Send the write again only after he has; any other answer isn't a yes.`;
  return { decision: "deny", waiting: true, reason: `WAITING FOR JOSH: ${what}. ${next}\n${odd}${told}`,
    show: `${odd}${told}\nTo let this session write anyway, for as long as this Studio Pro stays open, type this yourself once Claude has stopped (a suggestion you accept doesn't count): ${words(code)}\nTo end it later, press Esc if Claude is working, then send only: no (or: stop). One sent while it works may not count.` };
}

if (isMain(import.meta.url)) {
  const event = readEvent();
  if (event) answer(projectDir(event), event, await preflight(event, { startedAt: processStartedAt() }));
  process.exit(0);
}
