// Limits on outward-facing wording (SPB-106). A project lists words and phrases that must never appear
// in anything posted or committed outside the workspace, in .claude/mendix-project.json:
//   "outward": { "forbid": ["mirror", "Claude", "ported"], "label": "AI Generated Summary" }
// The one required label line (default "AI Generated Summary", as Gate 7 posts it) is allowed even when
// it contains a forbidden word. No list, or an empty one: nothing is limited.
// Used by hooks/outward-wording.mjs (ticket-system writes) and skills/autonomous/scripts/commit.mjs.

export const DEFAULT_LABEL = "AI Generated Summary";

export function outwardRules(project) {
  const o = (project && project.outward) || {};
  const forbid = Array.isArray(o.forbid) ? o.forbid.filter((w) => typeof w === "string" && w.trim()).map((w) => w.trim()) : [];
  const label = typeof o.label === "string" && o.label.trim() ? o.label.trim() : DEFAULT_LABEL;
  return { forbid, label };
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Case-insensitive. A term that starts with a letter or digit must start a word ("ported" is not found in
// "supported"); the end is left open, so endings still count ("mirrors", "Claude's", "porting" for "port").
function pattern(term) {
  const start = /^\w/.test(term) ? "(?<![\\w])" : "";
  return new RegExp(start + esc(term), "i");
}

// The label line: the label alone on its line, allowing markdown emphasis or a heading mark around it.
function withoutLabel(text, label) {
  const l = esc(label.toLowerCase());
  return text
    .split(/\r?\n/)
    .filter((line) => !new RegExp(`^[\\s#*_>\`-]*${l}[\\s*_\`:.]*$`, "i").test(line))
    .join("\n");
}

// Every forbidden term found in the text, in list order, each once.
export function findForbidden(text, rules) {
  if (!rules || !rules.forbid.length || typeof text !== "string" || !text) return [];
  const body = withoutLabel(text, rules.label);
  return rules.forbid.filter((t) => pattern(t).test(body));
}

// Every string value in a tool call's input, joined: comment bodies, summaries, descriptions, fields.
export function inputText(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => inputText(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => inputText(v, out));
  return out.join("\n");
}
