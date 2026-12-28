// Commit and push through Studio Pro's connection (its vc_commit and vc_push handlers), for vc.mjs and the hands-off
// commit.mjs. On Studio Pro 11.17 these commit and push with no window: the commit carries Studio Pro's own
// mx_metadata note, like its Commit window's (SPB-069, proven on the 11.17 throwaway copy 2026-12-09; 11.17.1: SPB-261; 11.18.0: SPB-258). Everywhere else
// this is null and the callers keep Studio Pro's window (sp-merge.ps1 / sp-commit.ps1): up to 11.14 the connection has no
// handlers, and on 11.15.0 both tries, on one day, waited behind a Sign In box past the connection's 30 s limit; the commit landed
// once the box was cancelled (SPB-069; prove-version.mjs's sharing/direct tries it again on each run). Which versions: studio-pro-versions.mjs.
//
// Only these calls go through here: vc_commit, vc_push, and reading /version-control/*.json. Claude's own direct
// vc_commit / vc_push (SPB-153) are checked by hooks/guard-handlers.mjs with lib/direct-vc.mjs instead.
//
// open(port, { mpr }) → null when the connection doesn't answer or has no vc_commit and vc_push; else
//   { changes(), commits(), commit(message), push() }.
//   commit/push → { ok: true, text } or { ok: false, text }: Studio Pro's own words either way. A timeout is
//   { ok: false, timedOut: true }: the step may still have landed, so callers check git before saying anything.
//   Before each, Studio Pro's version-control sign-in box is looked for (lib/sign-in-box.mjs, read-only, by `mpr`):
//   showing, the step isn't sent and is { ok: false, signIn: true, text: "answer Studio Pro's sign-in box first: …" };
//   a look that fails is a warning and the step goes ahead (SPB-074). One that comes up during the step is cancelled
//   (lib/decline-sign-in.mjs, SPB-306), and a step that then failed carries signIn: true and says so. A step that times out is looked again, and
//   carries signIn: true and the box named in its text when the box is what held it. When Studio Pro's question about
//   unsaved documents held it, one that wasn't there before the step, it is answered Cancel and the step is
//   { ok: false, text: "UNSAVED: ..." }: it didn't go ahead, and save-app.ps1 -ForCommit clears it (SPB-301).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { declined, startDecline } from "./decline-sign-in.mjs";
import { connect, resultText } from "./mcp-rpc.mjs";
import { findSignInBox, signInMessage } from "./sign-in-box.mjs";
import { fact } from "./studio-pro-versions.mjs";

const OK = { vc_commit: /Committed successfully/i, vc_push: /Push succeeded/i };
// a Studio Pro this was proven on (studio-pro-versions.mjs); any other keeps Studio Pro's window
export const provenVersion = (version) => fact(version, "directCommit") === true;

const RUN_QUESTION = fileURLToPath(new URL("../skills/autonomous/scripts/run-question.ps1", import.meta.url));
const cancelQuestion = (mpr, step) => (spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", RUN_QUESTION, "-Mpr", mpr, "-Refuse", step, "-Utf8"], { encoding: "utf8", timeout: 180000, windowsHide: true }).stdout ?? "").trim();

export async function open(port, { timeoutMs = 300000, mpr = null, signIn = findSignInBox, unsaved = cancelQuestion, decline = startDecline, warn = (m) => console.error(m) } = {}) {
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

  const STEP = { vc_commit: "commit", vc_push: "push" };
  async function handler(name, payload) {
    // a box the step itself brings up is cancelled while it runs (SPB-306)
    const boxes = decline(mpr), box = signIn(mpr);
    if (box.state === "present") { await boxes.end(); return { ok: false, signIn: true, text: signInMessage(STEP[name]) }; }
    if (box.state !== "absent") warn(`note: couldn't look for Studio Pro's sign-in box (${box.detail}); going on with the ${STEP[name]}`);
    else boxes.go();   // a look that failed can't tell a box of the step's from one a person has open, so then none is cancelled
    let r = await send(name, payload); const n = await boxes.end();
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
      const text = resultText(res).trim();
      const ok = !res.isError && OK[name].test(text);
      // Studio Pro's own 30 s limit on the call comes as an error answer too (11.17.0), and only these words of it: a push
      // whose network timed out did fail, and says so in its own words
      return !ok && res.isError && /Request did not receive a response within the configured timeout/i.test(text) ? { ok, timedOut: true, text } : { ok, text };
    } catch (e) {
      const msg = String(e.message || e);
      return { ok: false, timedOut: /timed out|timeout|aborted/i.test(msg), text: msg };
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
    changes: () => readVc("changes.json"),
    commits: () => readVc("commits.json"),
    commit: (message) => handler("vc_commit", { message: String(message) }),
    push: () => handler("vc_push", {}),
  };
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
