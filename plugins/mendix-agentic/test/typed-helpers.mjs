// A message as Claude Code records it in a session's transcript (lib/typed-message.mjs), in a file of the test's own.
import crypto from "node:crypto";
import fs from "node:fs";

/** Adds the message's entry to `file`; returns what the hooks are given about it. `promptSource: undefined` leaves the field out. */
export function sent(file, text = "x", entry = {}, id = crypto.randomUUID()) {
  fs.appendFileSync(file, `${JSON.stringify({ type: "user", promptId: id, promptSource: "typed", origin: { kind: "human" }, entrypoint: "cli", timestamp: new Date().toISOString(), message: { role: "user", content: text }, ...entry })}\n`);
  return { prompt_id: id, transcript_path: file };
}
/** One sent while Claude worked. */
export const queued = (file, text, origin = { kind: "human" }, commandMode = "prompt", more = {}) => fs.appendFileSync(file, `${JSON.stringify({ type: "attachment", uuid: crypto.randomUUID(), entrypoint: "cli", timestamp: new Date().toISOString(), attachment: { type: "queued_command", commandMode, origin, prompt: text, source_uuid: crypto.randomUUID(), ...more } })}\n`);
export const SUGGESTED = { promptSource: "suggestion_accepted", acceptedSuggestion: true };
