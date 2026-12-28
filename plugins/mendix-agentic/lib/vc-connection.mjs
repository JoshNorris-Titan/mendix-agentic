// Commit and push through Studio Pro's connection (its vc_commit and vc_push handlers), for vc.mjs and the hands-off
// commit.mjs. These commit and push with no window: the commit carries Studio Pro's own
// mx_metadata note, like its Commit window's (SPB-069, proven on the 11.17 throwaway copy 2026-12-09; 11.17.1: SPB-261; 11.18.0: SPB-258; 11.15.0 to
// 11.16.1: SPB-300). They go through over errors in the app without asking, so the callers look first (commit-check.mjs; commit.mjs by
// its own mx check). Everywhere else
// this is null and the callers keep Studio Pro's window (sp-merge.ps1 / sp-commit.ps1): up to 11.14 the connection has no
// handlers. Which versions: studio-pro-versions.mjs.
//
// Only these calls go through here: vc_commit, vc_push, and reading /version-control/*.json. Claude's own direct
// vc_commit / vc_push (SPB-153) are checked by hooks/guard-handlers.mjs with lib/direct-vc.mjs instead.
//
// open(port, { mpr }) → null when the connection doesn't answer or has no vc_commit and vc_push, or when it isn't proven that the
//   Studio Pro on the port is the one that has `mpr` open (a note says so); else { otherApp, changes(), commits(), commit(message),
//   push() }. otherApp: null, or why nothing may go over it: another app's Studio Pro answers there. The callers refuse with it.
//   Who serves the port is asked again right before each commit and push (lib/connection-owner.mjs, SPB-300); nothing is sent then:
//   { ok: false, otherApp: true, text } refuse; { ok: false, unproven: true, text } use Studio Pro's window, which goes by the lock.
//   commit/push → { ok: true, text } or { ok: false, text }: Studio Pro's own words either way, or that it was never reached. Anything
//   else is no answer (lib/vc-answer.mjs: a timeout, a connection that broke, words not known to be a refusal):
//   { ok: false, timedOut: true, before }: the step may still have landed, so callers check git before saying anything.
//   before: the names of the windows open before the step, null when they couldn't be looked at.
//   Before each, Studio Pro's version-control sign-in box is looked for (lib/sign-in-box.mjs, read-only, by `mpr`):
//   showing, the step isn't sent and is { ok: false, signIn: true, text: "answer Studio Pro's sign-in box first: …" };
//   a look that fails is a warning and the step goes ahead (SPB-074). One that comes up during the step is cancelled
//   (lib/decline-sign-in.mjs, SPB-306), and a step that then failed carries signIn: true and says so. A step that times out is looked again, and
//   carries signIn: true and the box named in its text when the box is what held it. When Studio Pro's question about
//   unsaved documents held it, one that wasn't there before the step, it is answered Cancel and the step is
//   { ok: false, text: "UNSAVED: ..." }: it didn't go ahead, and save-app.ps1 -ForCommit clears it (SPB-301). Known limit: a person's
//   own such question, opened while the step ran, can't be told from the step's and is answered Cancel too: nothing of theirs is lost,
//   and they press their button again.
//   Before a commit, documents the suite's scripts changed through the model service are cleared of that question first (lib/model-writes.mjs,
//   SPB-328), and what was saved is a note. Unsaved work that isn't theirs stops the commit, unsaved: { ok: false, text: "UNSAVED: ..." }.
//   clear: false leaves that out (commit.mjs: its files were reviewed as they are).
import { spawnSync } from "node:child_process";
import { BY_HAND, whoServes } from "./connection-owner.mjs";
import { fileURLToPath } from "node:url";
import { declined, startDecline } from "./decline-sign-in.mjs";
import { connect, resultText } from "./mcp-rpc.mjs";
import { findSignInBox, signInMessage } from "./sign-in-box.mjs";
import { fact } from "./studio-pro-versions.mjs";
import { answerKind } from "./vc-answer.mjs";
import { clearBeforeCommit, clearModelWrites, theirsText } from "./model-writes.mjs";

// a Studio Pro this was proven on (studio-pro-versions.mjs); any other keeps Studio Pro's window
export const provenVersion = (version) => fact(version, "directCommit") === true;

const RUN_QUESTION = fileURLToPath(new URL("../skills/autonomous/scripts/run-question.ps1", import.meta.url));
// also lib/direct-vc.mjs's, after Claude's own call (SPB-305)
// The input lock never waits, and the helper that cancels a Sign In box can hold it a second or two past its end: a script it
// refused is run again for LOCK_MS. A time limit each, which the hook that calls them has to fit in (hooks.json)
export const LOCK_MS = 10_000, QUESTION_MS = 120_000;
const LOCKED = /another agent is using the mouse and keyboard/;
export function whenLockFree(run, { ms = LOCK_MS, wait = 1000 } = {}) {
  for (const end = Date.now() + ms; ;) {
    const r = run(); if (!LOCKED.test(`${r.stdout ?? ""}${r.stderr ?? ""}`) || Date.now() >= end) return r;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
  }
}
export const cancelQuestion = (mpr, step) => (whenLockFree(() => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", RUN_QUESTION, "-Mpr", mpr, "-Refuse", step, "-Utf8"], { encoding: "utf8", timeout: QUESTION_MS, windowsHide: true })).stdout ?? "").trim();

export async function open(port, { timeoutMs = 300000, mpr = null, signIn = findSignInBox, owner = whoServes, unsaved = cancelQuestion, decline = startDecline, clear = clearBeforeCommit, warn = (m) => console.error(m) } = {}) {
  if (!port) return null;
  let c;
  try { c = await connect(port, { timeoutMs, client: "mendix-agentic-vc" }); } catch { return null; }
  // Studio Pro names its own version in the handshake ("mendix-studio-pro" "11.17.0")
  if (!provenVersion(c.init && c.init.serverInfo && c.init.serverInfo.version)) return null;
  let names = [];
  try {
    const tools = (await c.rpc("tools/list", {})).tools.map((t) => t.name);
    if (!tools.includes("execute_handler") || !tools.includes("query_handlers")) return null;
    const det = JSON.parse(resultText(await c.rpc("tools/call", { name: "query_handlers", arguments: { operation: "getDetails", names: ["vc_commit", "vc_push"] } })));
    names = (det.handlers || []).map((h) => h.name);
  } catch { return null; }
  if (!names.includes("vc_commit") || !names.includes("vc_push")) return null;
  const first = owner(port, mpr);
  if (first.is === "unknown") { warn(`note: Studio Pro's connection isn't used: it isn't proven to be this app's (${first.why})`); return null; }
  const otherApp = first.is === "other" ? `${first.text}. ${BY_HAND}` : null;

  const STEP = { vc_commit: "commit", vc_push: "push" };
  async function handler(name, payload) {
    if (otherApp) return { ok: false, otherApp: true, text: `${otherApp}. The ${STEP[name]} wasn't sent` };
    const at = Date.now(), first = name === "vc_commit" && mpr && clear ? clear(mpr, { lockFree: whenLockFree }) : null;
    if (first?.state === "theirs") return { ok: false, text: `UNSAVED: ${theirsText(mpr, first.said)}` };
    if (first?.state === "open") return { ok: false, text: `the commit wasn't sent, since a window may still be open in Studio Pro from the look before it: ${first.said}` };
    if (first?.said) warn(first.state === "clear" ? `note: saved before the commit, any edit of Josh's in it too: ${first.said}` : `note: couldn't see whether Studio Pro counts a document as unsaved (${first.said}); going on with the commit`);
    // a box the step itself brings up is cancelled while it runs (SPB-306)
    const boxes = decline(mpr), box = signIn(mpr);
    if (box.state === "present") { await boxes.end(); return { ok: false, signIn: true, text: signInMessage(STEP[name]) }; }
    if (box.state !== "absent") warn(`note: couldn't look for Studio Pro's sign-in box (${box.detail}); going on with the ${STEP[name]}`);
    else boxes.go();   // a look that failed can't tell a box of the step's from one a person has open, so then none is cancelled
    // the last thing before it is sent
    const who = owner(port, mpr);
    if (who.is !== "own") { await boxes.end(); return who.is === "other" ? { ok: false, otherApp: true, text: `${who.text}. ${BY_HAND}. The ${STEP[name]} wasn't sent` } : { ok: false, unproven: true, text: `the connection isn't proven to be this app's any more (${who.why}), so the ${STEP[name]} wasn't sent over it` }; }
    let r = await send(name, payload); const n = await boxes.end();
    if (r.ok && name === "vc_commit") clearModelWrites(mpr, at);   // it asked about none of them
    if (r.timedOut) r.before = box.windows ?? null;
    if (n && r.ok) warn(`note: ${declined(n)}`);
    else if (n) r = { ...r, text: `${r.text}; ${declined(n)}` };   // not signIn: the step was sent, and may have failed over something else
    // what held a step that timed out: a box showing now is named, so nobody waits on it blind
    const now = r.timedOut ? signIn(mpr) : null;
    if (now?.state === "absent" && now.windows?.includes("Question") && box.windows && !box.windows.includes("Question")) {
      const said = unsaved(mpr, STEP[name]);
      if (/^UNSAVED:/.test(said) && !/ still open /.test(said)) return { ok: false, text: `${said}. Save the app first (save-app.ps1 -ForCommit), then run this again` };
      return { ...r, text: `${r.text}; Studio Pro asks a question, which holds it${said ? ` (${said})` : ""}` };
    }
    if (now?.state === "present") return { ...r, signIn: true, text: `${r.text}; Studio Pro is showing its version-control Sign In box, which holds it until Josh answers it` };
    return r;
  }
  async function send(name, payload) {
    try {
      const res = await c.rpc("tools/call", { name: "execute_handler", arguments: { name, payload } });
      const text = resultText(res).trim(), kind = answerKind(name, text, { failed: !!res?.isError });
      return kind === "ok" ? { ok: true, text } : kind === "late" ? { ok: false, timedOut: true, text: text || "it gave no words" } : { ok: false, text };
    } catch (e) {
      // no answer of Studio Pro's came through: one that was never reached got nothing, any other may have it
      const msg = String(e.message || e);
      if (/ECONNREFUSED/.test(`${e.cause?.code} ${msg}`)) return { ok: false, text: `Studio Pro's connection was never reached (${e.cause?.code ?? msg}), so nothing was sent` };
      return { ok: false, timedOut: true, text: /timed out|timeout|aborted/i.test(msg) ? msg : `the connection broke before it answered (${msg})` };
    }
  }
  async function readVc(file) {
    try {
      const res = await c.rpc("tools/call", { name: "read_file", arguments: { path: `/version-control/${file}` } });
      return JSON.parse(resultText(res));
    } catch { return null; }
  }
  return {
    // { changedDocuments, changedFiles } as Studio Pro sees them (its in-memory model included), or null
    otherApp,
    changes: () => (otherApp ? null : readVc("changes.json")),
    commits: () => (otherApp ? null : readVc("commits.json")),
    commit: (message) => handler("vc_commit", { message: String(message) }),
    push: () => handler("vc_push", {}),
  };
}

// A push over the connection that ran out of time behind Studio Pro's "could not be sent" box did fail: close() closes that box and
// returns its words, which are the answer then, with what was said of a Sign In box kept. A box from before the push, or not known to
// be newer, is another step's: it is left as it is and named (SPB-305).
export const boxedBefore = (windows) => !windows || windows.some((w) => w === "Error" || w === "Warning");
export async function pushClosing(conn, close) {
  const p = await conn.push(); if (p.ok || p.signIn || !p.timedOut) return p;
  if (boxedBefore(p.before)) return p.before ? { ...p, text: `${p.text}; Studio Pro had a box open before the push (${p.before.filter((w) => w === "Error" || w === "Warning").join(", ")}), which was left: read it there` } : p;
  const said = close();
  return said ? { ok: false, text: `${said.replace(/\s+/g, " ").trim()}${p.text.match(/; Studio Pro's Sign In box came up.*/)?.[0] ?? ""}` } : p;
}
// A step sent over the connection that got no answer in its time can still land: found() is asked again for ms. → what it found, or ""
export const LATE_MS = 15_000;
export async function landsLate(found, ms = LATE_MS) {
  for (const end = Date.now() + ms; ;) { const r = found(); if (r || Date.now() >= end) return r || ""; await new Promise((k) => setTimeout(k, 500)); }
}

// commit.mjs's refusal for a push over the connection that didn't succeed after its commit, or null when it did. A
// push that timed out may still land once a box is answered, so it never says the push didn't go.
export function pushRefusal(p, sha) {
  if (p.ok) return null;
  const box = p.signIn ? "; only Josh can sign in" : "";
  return p.timedOut
    ? `Studio Pro committed ${sha}, but its push over the connection didn't finish (${p.text}); it may still land once Studio Pro is answered. Never commit again; park${box}, and check the remote's branch before pushing`
    : `Studio Pro committed ${sha}, but its push didn't go: ${p.text}. Never commit again; ${box ? "park (only Josh can sign in, then push)" : "run commit.mjs again, which only pushes that commit, and park if that fails too"}`;
}

// Nothing for Studio Pro to commit: its own list of changes is empty on both counts.
export const nothingToCommit = (changes) => !!changes && !(changes.changedDocuments || []).length && !(changes.changedFiles || []).length;
