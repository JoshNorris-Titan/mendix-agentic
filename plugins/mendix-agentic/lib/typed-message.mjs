// How a message reached this session, from Claude Code's own record of the session (the transcript, one JSON entry a line):
// only one Josh typed counts as his yes (SPB-283). Pressing Enter on a suggestion Claude Code offers sends it as if he had written it.
//
// Seen on Claude Code 2.1.357: the message's `user` entry has the prompt_id the hooks get, as promptId, and a promptSource: typed,
// suggestion_accepted (with acceptedSuggestion: true), sdk, system, queued. Its origin.kind is "human" for a suggestion too, so
// it isn't looked at. The entry isn't on disk yet when UserPromptSubmit runs, so it is looked for when the yes is used.
//
// Limit: input another program types into the terminal looks typed.
import fs from "node:fs";

const WINDOWS = [1, 4, 16, 64].map((mb) => mb * 1024 * 1024);   // read from the end, and no further back than the last
const WAIT_MS = 2000, PAUSE_MS = 100;

// The entries of the message itself: whole lines, their own top-level fields. What a tool returned or a message quoted is text
// inside an entry, never an entry; a tool's result is a `user` entry of its own and isn't the message. Nor is the summary a
// compaction writes: a `user` entry with the same promptId and no promptSource.
function entriesOf(file, id, windows) {
  let fd;
  try { fd = fs.openSync(file, "r"); } catch { return []; }
  try {
    const size = fs.fstatSync(fd).size;
    for (const [i, w] of windows.entries()) {
      if (i && windows[i - 1] >= size) break;   // all of it was read
      const from = Math.max(0, size - w), buf = Buffer.alloc(size - from);
      const lines = buf.toString("utf8", 0, fs.readSync(fd, buf, 0, buf.length, from)).split("\n");
      if (from) lines.shift();   // cut off at the front
      const found = lines.filter((l) => l.includes(id)).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } })
        .filter((e) => e?.type === "user" && e.promptId === id && !e.isMeta && !e.isSidechain && !e.isCompactSummary && e.toolUseResult === undefined
          && !(Array.isArray(e.message?.content) && e.message.content.some((c) => c?.type === "tool_result")));
      if (found.length) return found;
    }
  } catch { /* not readable: not found */ } finally { fs.closeSync(fd); }
  return [];
}

/** Whether Josh typed this message: null when he did, else why it doesn't count, as text for him and Claude. Waits up to two seconds for the entry. */
export function notTyped(promptId, files, entrypoint = process.env.CLAUDE_CODE_ENTRYPOINT) {
  const again = "He has to type the words himself; a suggestion he accepts doesn't count.";
  if (typeof promptId !== "string" || !/^[\w-]{8,80}$/.test(promptId)) return `Claude Code didn't say which message the yes came in, so it can't be checked and doesn't count. ${again}`;
  const at = [...new Set(files.filter((f) => typeof f === "string" && f))], end = Date.now() + WAIT_MS;
  let found = [];
  for (let windows = WINDOWS; ; windows = WINDOWS.slice(0, 1)) {   // after the first look only the newest part can hold it
    for (const f of at) if ((found = entriesOf(f, promptId, windows)).length) break;
    if (found.length || !at.length || Date.now() >= end) break;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PAUSE_MS);
  }
  if (!found.length) return `The message the yes came in isn't in Claude Code's record of this session, so it can't be checked and doesn't count. ${again}`;
  if (found.every((e) => e.promptSource === undefined && !e.acceptedSuggestion)) return "This Claude Code version doesn't record how a message was sent, so a yes he typed can't be told from an accepted suggestion, and none counts. That isn't Josh's fault: it needs a Claude Code version that records it (2.1.357 does).";
  if (found.every((e) => e.promptSource === "typed" && !e.acceptedSuggestion)) return null;
  const odd = found.find((e) => e.promptSource !== "typed" || e.acceptedSuggestion), how = String(odd.promptSource ?? "");
  // the desktop app records what Josh types there as "sdk", like a message a program sent: they can't be told apart
  if (how === "sdk" && !odd.acceptedSuggestion && entrypoint && entrypoint !== "cli") return "This app doesn't record that he typed the message with the yes: it marks every message as sent by a program. So no yes counts here, and typing it again won't help. Do this from a session in a terminal instead.";
  return `${odd.acceptedSuggestion || how === "suggestion_accepted" ? "The yes was a suggestion that was accepted, not typed" : `Claude Code recorded the message with the yes as "${/^[\w-]{1,30}$/.test(how) ? how : "something else"}", not as typed`}, so it doesn't count. ${again}`;
}
