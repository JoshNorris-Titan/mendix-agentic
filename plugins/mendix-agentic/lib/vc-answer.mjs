// What an answer to vc_commit or vc_push means, for both ways it is asked: the suite's scripts (lib/vc-connection.mjs) and Claude's
// own call (lib/direct-vc.mjs checkAfter). Only words known to be Studio Pro's own refusal say that the step is over. Anything else
// after it was sent (a time-out, a connection that broke, an empty or cut-off answer, HTTP 502, words not known here) is no answer:
// the step may still land, and a second commit would double it (SPB-300).
// answerKind(handler, text, { failed }) →
//   "ok"       it worked, in Studio Pro's words
//   "refused"  Studio Pro says it didn't go, whatever stopped it ("Push failed: ... Connection timed out")
//   "never"    the connection wasn't there, so nothing was sent
//   "late"     no answer: look in git, and never send it again
export const OK = { vc_commit: /Committed successfully/i, vc_push: /Push succeeded/i };
// what the words come wrapped in
const WRAP = /^\s*(?:(?:MCP )?error:\s*|(?:Error )?(?:invoking|calling|executing) (?:tool|handler) '[^']*':\s*|Error invoking tool '[^']*':\s*)+/i;
const REFUSED = [
  /^(?:there (?:are|is|were|was) )?(?:no|nothing)(?: \w+){0,3} to (?:commit|push)\b/i,
  /^(?:the |your )?(?:commit|push)(?:ting|ing)?(?: \w+){0,3} (?:failed|(?:was |is |has been )(?:aborted|rejected|refused|cancell?ed|denied)|(?:could|did|can)(?: ?not|n't))\b/i,
  /^(?:could not|couldn't|cannot|can't|unable to|failed to) (?:commit|push)\b/i,
  /could not be sent to the remote repository/i,
  /^(?:fatal|error|remote|hint|! \[(?:remote )?rejected\]): /i,
];
export const TIMED = /timed out|timeout|aborted|did not receive a response/i;
export function answerKind(handler, text, { failed = false } = {}) {
  const said = String(text ?? "").trim(), bare = said.replace(WRAP, "");
  if (!failed && OK[handler].test(said)) return "ok";
  if (REFUSED.some((r) => r.test(bare))) return "refused";
  if (/\bECONNREFUSED\b|\bMCP server\b.*\bis not connected\b/i.test(said)) return "never";
  return "late";
}
