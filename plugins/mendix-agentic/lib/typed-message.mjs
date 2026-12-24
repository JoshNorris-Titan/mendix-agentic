// What Josh himself sent in this session, from Claude Code's own record of it (the transcript, one JSON entry a line). His request or
// his plain yes is what lets a guarded command go (lib/portal-yes.mjs, SPB-298).
//
// Seen on Claude Code 2.1.357. A message he sent is
//   * a `user` entry with origin.kind "human" and a promptSource: "typed" in a terminal, "sdk" in the desktop app; or
//   * sent while Claude worked: an `attachment` entry of type queued_command, commandMode "prompt", origin.kind "human", with
//     attachment.inputSource "suggestion_accepted" for an accepted suggestion (2.1.355).
// One that waited and began the next turn is a `user` entry stamped when it left the queue; its queue-operation entry has the time he sent it.
// Not his: promptSource "suggestion_accepted" (one Enter on words Claude Code offered: a stray key press can do that, SPB-280, SPB-283),
// an entry of a program's own session (entrypoint sdk-..., claude -p, also --resume), and notices, timers and other agents, whose
// origin is another kind or missing. What a tool returned or a message quoted is text inside an entry, never an entry.
// The entry carries the prompt_id hooks get, as promptId; it may not be on disk yet when a message has only just come in.
//
// Limit: input another program types into the terminal looks typed.
import fs from "node:fs";

const WINDOWS = [1, 4, 16, 64].map((mb) => mb * 1024 * 1024);   // read from the end, and no further back than the last
const WAIT_MS = 2000, PAUSE_MS = 100;

const NOTICE = /^<(?:task-notification|agent-message|cross-session-message)\b/;   // waits in the same queue, and is never his

const parse = (l) => { try { return JSON.parse(l); } catch { return null; } };
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x?.type === "text").map((x) => x.text).join("\n") : "");
const timeOf = (e) => { const t = Date.parse(e?.timestamp ?? ""); return Number.isFinite(t) ? t : null; };

// One entry as { id, at, text } when he sent it, { odd } when it nearly is and why it doesn't count, else null.
function read(e) {
  if (!e || e.isMeta || e.isSidechain || e.isCompactSummary) return null;
  const a = e.type === "attachment" ? e.attachment : null, queued = a?.type === "queued_command" && a.commandMode === "prompt";
  if (e.type !== "user" && !queued) return null;
  const origin = queued ? a.origin : e.origin, source = queued ? "queued" : e.promptSource;
  if (origin?.kind !== "human" || /^sdk-/.test(e.entrypoint ?? "")) return null;
  const at = timeOf(e), text = textOf(queued ? a.prompt : e.message?.content), id = queued ? a.source_uuid ?? e.uuid : e.promptId;
  if (at === null || typeof id !== "string") return null;
  if (e.acceptedSuggestion || a?.acceptedSuggestion || a?.inputSource === "suggestion_accepted" || source === "suggestion_accepted") return { at, odd: "suggestion" };
  if (source === undefined) return { at, odd: "version" };
  if (!["typed", "queued"].includes(source) && !(source === "sdk" && e.entrypoint && e.entrypoint !== "cli")) return { at, odd: "other" };
  return { id, at, text };
}

// Every message in the record, at the time he sent it, also when it waited in the queue first; and what is still waiting, whoever sent it.
function messagesOf(lines) {
  const waiting = [], out = [];
  for (const l of lines) {
    if (!l.includes('"human"') && !l.includes('"queue-operation"')) continue;
    const e = parse(l);
    if (e?.type === "queue-operation") {
      const text = typeof e.content === "string" ? e.content.trim() : null, i = waiting.findIndex((w) => w.text === text);
      if (e.operation === "enqueue" && text && !NOTICE.test(text) && timeOf(e) !== null) waiting.push({ text, at: timeOf(e) });
      else if (e.operation === "remove" && i >= 0 && !out.some((m) => m.text?.trim() === text)) waiting.splice(i, 1);
      continue;
    }
    const m = read(e);
    if (!m) continue;
    const i = waiting.findIndex((w) => w.text === m.text?.trim());
    if (i >= 0) m.at = Math.min(m.at, waiting.splice(i, 1)[0].at);
    out.push(m);
  }
  return { out, waiting };
}

/** What Josh sent since `since` (ms), oldest first: { messages: [{ id, at, text }], odd: [{ at, odd }], waiting: [{ at, text }], known }. `waiting`
 *  hasn't reached Claude yet and may be anyone's: it can take something back, never allow it. `known` is false when the
 *  message this turn began with (promptId) isn't in the record within two seconds, or there is no record: then what he sent last isn't known. */
export function fromJosh(transcript, since, promptId) {
  const none = { messages: [], odd: [], waiting: [], known: false }, end = Date.now() + WAIT_MS;
  if (typeof transcript !== "string" || !transcript || typeof promptId !== "string" || !/^[\w-]{8,80}$/.test(promptId)) return none;
  for (;;) {
    let lines = [];
    try {
      const fd = fs.openSync(transcript, "r");
      try {
        const size = fs.fstatSync(fd).size;
        for (const w of WINDOWS) {
          const from = Math.max(0, size - w), buf = Buffer.alloc(size - from);
          lines = buf.toString("utf8", 0, fs.readSync(fd, buf, 0, buf.length, from)).split("\n");
          if (!from) break;
          lines.shift();   // cut off at the front
          let first = null;
          for (const l of lines) if (l.includes('"timestamp"') && (first = timeOf(parse(l))) !== null) break;
          if (first !== null && first < since && lines.some((l) => l.includes(promptId))) break;
        }
      } finally { fs.closeSync(fd); }
    } catch { /* not there yet, or not readable */ }
    const known = lines.some((l) => l.includes(promptId) && parse(l)?.promptId === promptId);
    if (known || Date.now() >= end) {
      const { out, waiting } = messagesOf(lines), all = out.filter((m) => m.at >= since).sort((a, b) => a.at - b.at);
      return { messages: all.filter((m) => !m.odd), odd: all.filter((m) => m.odd), waiting: waiting.filter((m) => m.at >= since), known };
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PAUSE_MS);
  }
}
