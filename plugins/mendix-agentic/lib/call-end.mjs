// Which of these calls Claude Code has finished with, from its own record of the session (the transcript, one JSON entry a line),
// for a call no hook heard the end of: declined at the permission prompt, refused by another hook, or stopped by Josh (SPB-323).
// Claude Code runs no hook after any of those, except where its auto mode refuses. files: the session's and its subagents' own.
// → Map of id → { at, ran }; ran false: it never went out. A decline at the prompt is written with the same words as a call that was
// stopped while it ran, so both count as having run. A call with no answer in the last TAIL bytes isn't in it, nor one in a file not
// read yet at `until`.
import fs from "node:fs";

const TAIL = 4 * 1024 * 1024;
const NEVER = /^(Error: )?(PreToolUse:\S+ hook error|Permission (for|to) .{0,300}denied|Claude requested permissions)/i;
function tail(file) {
  let h; try { h = fs.openSync(file, "r"); const { size } = fs.fstatSync(h), n = Math.min(size, TAIL), b = Buffer.alloc(n); fs.readSync(h, b, 0, n, size - n); return b.toString("utf8"); } catch { return ""; } finally { if (h !== undefined) fs.closeSync(h); }
}
export function endedCalls(files, ids, until = Infinity) {
  const out = new Map(); if (!ids.length) return out;
  for (const file of files) for (const line of Date.now() > until ? [] : tail(file).split("\n")) {
    if (!line.includes("tool_result") || !ids.some((id) => line.includes(id))) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    const at = Date.parse(e.timestamp); if (e.type !== "user" || !at || !Array.isArray(e.message?.content)) continue;
    for (const c of e.message.content) if (c?.type === "tool_result" && ids.includes(c.tool_use_id)) {
      const text = typeof c.content === "string" ? c.content : Array.isArray(c.content) ? c.content.map((x) => x?.text ?? "").join("\n") : "";
      out.set(c.tool_use_id, { at, ran: !(c.is_error && NEVER.test(text)) });
    }
  }
  return out;
}
// The session's transcript, and those of these subagents of it: <session>/subagents/agent-<id>.jsonl beside it
export const transcriptsOf = (transcript, agents) => (transcript ? [transcript, ...agents.map((a) => `${transcript.replace(/\.jsonl$/i, "")}/subagents/agent-${a}.jsonl`)] : []);
