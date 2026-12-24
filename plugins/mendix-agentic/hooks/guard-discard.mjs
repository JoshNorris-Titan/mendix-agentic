// PreToolUse guard for Bash, PowerShell and Monitor: git reset, checkout, restore, clean, stash and switch wait for a yes Josh types
// (SPB-281). A ticket's model work stays uncommitted for days and one of these can throw it away. Claude Code's permission box
// alone isn't enough: stray input once answered one (SPB-280).
//   * The command is refused, and he is shown exactly what would run, the folder, and the words to type: `yes <six>`, from a code
//     made of the command and the folder. The same command, unchanged, then goes through once, by the rules of
//     lib/portal-yes.mjs: his whole message, typed by him, same session, ten minutes, taken back by his next message.
//   * Refused outright: in a hands-off run (MENDIX_AUTONOMOUS_RUN), in a session a program started, and from a subagent.
//   * Left alone: the few forms that can't lose anything, and commands that only mention one of the six (git-discard.mjs).
//   * The project's ask rules (lib/git-ask.mjs) stay as a second line, so Claude Code's box may still follow his yes.
// It stops mistakes, not a program written to get round it. The suite's own scripts run git themselves and don't pass here.
import fs from "node:fs";

let event, sent;
try { sent = fs.readFileSync(0, "utf8"); event = JSON.parse(sent); } catch { process.exit(0); }   // guard-exec.mjs refuses a call that can't be read
const cmd = String(event?.tool_input?.command ?? "");
// most commands end here, before anything is loaded; quotes and escapes a shell takes away don't hide the words
const bare = cmd.replace(/[\\`^]\r?\n|\$(?=["'])|["'`^\\]/g, "");
if (!/git/i.test(bare) || !/reset|checkout|restore|clean|stash|switch/i.test(bare)) process.exit(0);
const { discards } = await import("./git-discard.mjs");
const powershell = event.tool_name === "PowerShell", monitor = event.tool_name === "Monitor";   // Monitor runs its command in Git Bash, always in the background
if (!discards(cmd, powershell)) process.exit(0);

const { projectDir, readEvent, reply } = await import("./lib.mjs");
const { codeFor, planned, shown, takeYes, typedIn, words } = await import("../lib/portal-yes.mjs");
const { localDir } = await import("../lib/mendix-token.mjs"), { default: path } = await import("node:path");
readEvent(sent);   // so a refusal is logged
const deny = (m) => { reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${m}` } }); process.exit(0); };
const WHAT = "this git command can throw away uncommitted work";
if (process.env.MENDIX_AUTONOMOUS_RUN) deny(`${WHAT}, and a hands-off run never runs one. Nothing was run. The run's own scripts do what it needs; stop and report it.`);
if (event.agent_id) deny(`${WHAT}, and a subagent never runs one. Nothing was run. Report it to the main session, where Josh can say yes.`);
if (!typedIn()) deny(`${WHAT}, and this session was started by a program, so Josh can't say yes in it. Nothing was run.`);
const folder = event.cwd || projectDir(event), session = event.session_id;
const background = monitor || !!event.tool_input.run_in_background, open = !!event.tool_input.dangerouslyDisableSandbox;
const code = codeFor("git", event.tool_name, cmd, folder, background, open);
let odd = "";   // why a yes that came in doesn't count
try {
  if (takeYes(session, code, undefined, { transcript: event.transcript_path, refused: (m) => (odd = `${m}\n`) })) process.exit(0);   // no decision of its own: the project's ask rules still apply
  const about = { what: `the git command ${code}`, then: "It covers that command only, once: run it again now, exactly as before." };
  if (!shown(session, code, undefined, about)) deny("Claude Code didn't say which session this is, so Josh's yes can't be tied to it. Nothing was run.");
  planned(code);
} catch (e) { deny(`${WHAT}, and the note that lets Josh say yes to it can't be written (${e.code ?? e.message}, in ${path.join(localDir(), "portal-yes")}). Nothing was run. Tell Josh.`); }
// what can't be seen in the command is written out
const seen = cmd.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (c) => (c === "\n" || c === "\t" ? c : `<U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}>`));
// a long one is shown by its start and its end; the code is of all of it
const HEAD = 1400, TAIL = 600, left = seen.length - HEAD - TAIL;
const short = left <= 200 ? seen : `${seen.slice(0, HEAD)}\n[... ${left} characters in the middle aren't shown here; the yes covers them too ...]\n${seen.slice(-TAIL)}`;
const how = [background && "It runs in the background.", open && "It runs outside Claude Code's sandbox."].filter(Boolean).map((x) => `${x}\n`).join("");
const what = `${powershell ? "PowerShell" : monitor ? "Bash (Monitor)" : "Bash"} command:\n${short}\nFolder it starts in: ${folder}\n${how}It can throw away uncommitted work.`;
// not lib.mjs's reply(): waiting for a yes isn't a refusal to log
process.stdout.write(JSON.stringify({ systemMessage: `${odd}${what}\nTo go ahead, type this yourself once Claude has stopped (a suggestion you accept doesn't count): ${words(code)}`, hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
  permissionDecisionReason: `WAITING FOR JOSH: nothing was run. Show him this command and what it would throw away, and ask him to type exactly \`${words(code)}\` as his whole message, then end your turn. Run the same command again, unchanged, only after he has; any other answer isn't a yes, and Claude Code may still show its own box after it. Don't look for another way to do the same. If he sent it while you were still working, it didn't count: ask him to send it once more. (A branch change in the Mendix checkout goes through mendix-agentic:version-control instead. To only make a new branch, \`git switch -c <new>\` needs no yes; \`git checkout -b\` does, because it ends an unfinished merge.)\n${odd}${what}` } }));
process.exit(0);
