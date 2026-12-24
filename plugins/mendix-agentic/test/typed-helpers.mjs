// A message as Claude Code records it in a session's transcript (lib/typed-message.mjs), in a file of the test's own.
import crypto from "node:crypto";
import fs from "node:fs";

/** Adds the message's entry to `file`; returns what the hooks are given about it. `promptSource: undefined` leaves the field out. */
export function sent(file, entry = {}, id = crypto.randomUUID()) {
  fs.appendFileSync(file, `${JSON.stringify({ type: "user", promptId: id, promptSource: "typed", origin: { kind: "human" }, message: { role: "user", content: "x" }, ...entry })}\n`);
  return { prompt_id: id, transcript_path: file };
}
