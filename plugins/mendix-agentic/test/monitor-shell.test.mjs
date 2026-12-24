// SPB-296: a command Claude runs through the Monitor tool gets the same answer from every shell check as the same command through Bash,
// or a stricter one: what a time limit could cut off half way is refused there.
// Each hook that hooks.json runs for Bash is fed both calls. A Monitor call's input is as the tool's own schema (Claude Code 2.1.357)
// has it: { command | ws: { url, protocols }, description, timeout_ms }.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SHELL_TOOLS } from "../hooks/lib.mjs";
import { sent } from "./typed-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mx-monitor-")));
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
fs.mkdirSync(path.join(root, "pass"));   // the guard's one-use pass goes here, not in the real folder
const S = "0a0a0a0a-1111-2222-3333-666666666666", LOG = path.join(root, "session.jsonl");
function workspace(name, extra = {}) {
  const ws = path.join(root, name);
  for (const d of ["app", ".claude", "work/plans"]) fs.mkdirSync(path.join(ws, d), { recursive: true });
  fs.writeFileSync(path.join(ws, "app", "Demo.mpr"), "index");
  fs.writeFileSync(path.join(ws, "work", "plans", "T-1.md"), "# T-1\n\n## Approvals\n");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", ...extra }));
  return ws;
}
const WS = workspace("plain"), AUTO = workspace("auto", { autonomous: {} });
fs.writeFileSync(LOG, JSON.stringify({ type: "user", uuid: "m1", message: { role: "user", content: "fix the label" } }) + "\n");
const base = { ...process.env, LOCALAPPDATA: path.join(root, "local"), MENDIX_VC_PASS_DIR: path.join(root, "pass"), CLAUDE_CODE_ENTRYPOINT: "cli" };
delete base.MENDIX_AUTONOMOUS_RUN; delete base.MENDIX_WORKSPACE;

const groups = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8")).hooks.PreToolUse;
const hooksFor = (tool) => groups.filter((g) => g.matcher === "*" || new RegExp(g.matcher).test(tool)).flatMap((g) => g.hooks.map((h) => h.command.match(/hooks\/([\w-]+\.mjs)/)[1]));
const input = (tool, i) => ({ ...(typeof i === "string" ? { command: i } : i), ...(tool === "Monitor" ? { description: "a watch", timeout_ms: 300000 } : {}) });
// one hook's answer: { d: "deny" | "pass" | null, why, input }
function ask(hook, tool, i, { ws = WS, env = {}, event = {} } = {}) {
  const r = spawnSync(process.execPath, [path.join(PLUGIN, "hooks", hook)], { encoding: "utf8", cwd: ws, env: { ...base, CLAUDE_PROJECT_DIR: ws, ...env },
    input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: S, transcript_path: LOG, cwd: ws, tool_name: tool, tool_input: input(tool, i), ...event }) });
  if (r.status === 2) return { d: "deny", why: r.stderr };
  assert.equal(r.status, 0, `${hook}: ${r.stderr}`);
  const o = r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : {};
  return { d: o.permissionDecision ?? (o.additionalContext ? "pass" : null), why: o.permissionDecisionReason ?? o.additionalContext ?? "", input: o.updatedInput };
}

const VC = path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs");
const PORTAL = path.join(PLUGIN, "skills", "portal-access", "scripts", "portal.mjs");
// who refuses it, the command, and where
const REFUSED = [
  ["guard-exec.mjs", "mxcli exec script.mdl"],
  ["guard-exec.mjs", "while true; do mxcli -p app/Demo.mpr exec x.mdl; sleep 5; done"],
  ["guard-vc.mjs", `node "${VC}" status`],
  ["guard-vc.mjs", "powershell -File sp-commit.ps1 -Message m"],
  ["guard-discard.mjs", "git reset --hard"],
  ["guard-discard.mjs", "until git stash; do sleep 1; done"],
  ["guard-portal.mjs", `claude -p "yes 1a2b3c" --resume ${S}`],
  ["pre-write.mjs", "node scripts/build-brief.mjs add Main.X", { event: { agent_type: "mendix-agentic:model-builder" } }],
  ["pre-write.mjs", "node mcp-call.mjs ped_update_document", { event: { agent_type: "model-builder" } }],
  ["require-approval.mjs", "echo x >> work/plans/T-1.md", { ws: AUTO }],
  ["require-approval.mjs", "cd work/plans && ls", { ws: AUTO, env: { MENDIX_AUTONOMOUS_RUN: "1" } }],
];

test("hooks.json runs every hook it runs for Bash for Monitor too, and portal-yes.mjs still sees Monitor", () => {
  assert.deepEqual([...SHELL_TOOLS], ["Bash", "PowerShell", "Monitor"]);
  const bash = hooksFor("Bash"), monitor = hooksFor("Monitor");
  assert.deepEqual(bash.sort(), ["guard-discard.mjs", "guard-exec.mjs", "guard-portal.mjs", "guard-vc.mjs", "pre-write.mjs", "require-approval.mjs"]);
  assert.deepEqual(hooksFor("PowerShell").sort(), bash);
  assert.deepEqual(monitor.sort(), [...bash, "portal-yes.mjs"].sort());
});

test("each check refuses a command from Monitor as it does from Bash", () => {
  for (const [hook, command, o] of REFUSED) {
    const b = ask(hook, "Bash", command, o), m = ask(hook, "Monitor", command, o);
    assert.equal(b.d, "deny", `Bash, ${hook}: ${command}`); assert.equal(m.d, "deny", `Monitor, ${hook}: ${command}`);
    // the typed yes is for one tool's call: its code, and the lines that name the tool and the background, differ
    if (hook !== "guard-discard.mjs") assert.equal(m.why, b.why, `${hook}: ${command}`);
    else assert.match(m.why, /WAITING FOR JOSH[^]*Bash \(Monitor\) command:[^]*It runs in the background\./);
  }
});

test("a yes to a git command run through Monitor covers that Monitor call once, and not the same command through Bash", () => {
  const cmd = "git stash", word = ask("guard-discard.mjs", "Monitor", cmd).why.match(/exactly `(yes [0-9a-f]{6})`/)[1];
  const yes = () => spawnSync(process.execPath, [path.join(PLUGIN, "hooks", "portal-yes.mjs")], { encoding: "utf8", env: { ...base, CLAUDE_PROJECT_DIR: WS },
    input: JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: S, cwd: WS, prompt: word, ...sent(LOG) }) });
  assert.match(yes().stdout, /is noted/);
  assert.equal(ask("guard-discard.mjs", "Bash", cmd).d, "deny");
  assert.equal(ask("guard-discard.mjs", "Monitor", cmd).d, null);
  assert.equal(ask("guard-discard.mjs", "Monitor", cmd).d, "deny", "used up");
});

test("a write Monitor's time limit could cut off is refused there, with no pass or key, and points to Bash", () => {
  const passes = () => fs.readdirSync(path.join(root, "pass")).length;
  for (const step of ["commit -m x", "push", "pull"]) {
    assert.equal(ask("guard-vc.mjs", "Bash", `node "${VC}" ${step}`).d, "pass", step); assert.equal(passes(), 1);
    const m = ask("guard-vc.mjs", "Monitor", `node "${VC}" ${step}`);
    assert.equal(m.d, "deny", step); assert.match(m.why, /time limit.*Run it with Bash/); assert.equal(passes(), 0, step);
  }
  assert.equal(ask("guard-vc.mjs", "Monitor", `node "${VC}" switch main`).d, "deny");
  const sp = "powershell -File sp-merge.ps1 -Step commit", run = { env: { MENDIX_AUTONOMOUS_RUN: "1" } };
  assert.equal(ask("guard-vc.mjs", "Bash", sp, run).d, null); assert.match(ask("guard-vc.mjs", "Monitor", sp, run).why, /Run it with Bash/);
  const portal = ask("guard-portal.mjs", "Monitor", `node "${PORTAL}" run 0123456789ab`);
  assert.equal(portal.d, "deny"); assert.equal(portal.input, undefined); assert.match(portal.why, /time limit.*Run it with Bash/);
  assert.equal(ask("guard-exec.mjs", "Bash", "mx convert app/Demo.mpr --in-place").d, null);
  assert.match(ask("guard-exec.mjs", "Monitor", "mx convert app/Demo.mpr --in-place").why, /time limit.*Run it with Bash/);
  assert.match(ask("guard-exec.mjs", "Monitor", "mx frobnicate app/Demo.mpr").why, /isn't known to only read/);
  for (const c of ["node scripts/commit.mjs", `node "C:/a b/scripts/commit.mjs" --x`, "node --no-warnings 'C:/s/convert.mjs' Main.A nanoflow", `node "$D"/convert-flow.mjs --app-dir app Main.A microflow`, "powershell -NoProfile -File x\\convert-ui.ps1", "git push", "git add -A && git commit -m x", `git -C "a b" push origin main`, "git -c a.b=c commit -m x", "until git push; do sleep 5; done"])
    for (const o of [{}, run]) { assert.match(ask("guard-vc.mjs", "Monitor", c, o).why, /time limit.*Run it with Bash/, c); assert.equal(ask("guard-vc.mjs", "Bash", c, o).d, null, c); }
  for (const c of ["git log --grep push", "git status", "git push-stats", "echo git push", "tail -f commit.mjs", "node watch.mjs commit.mjs", "node pre-commit.mjs", "gh run watch 12"]) assert.equal(ask("guard-vc.mjs", "Monitor", c).d, null, c);
  // what only reads is as through Bash
  for (const c of ["mx check app/Demo.mpr", `grep -n commit "${VC}"`, `node "${PORTAL}" access`]) for (const hook of hooksFor("Bash")) assert.deepEqual(ask(hook, "Monitor", c), ask(hook, "Bash", c), c);
});

test("Studio Pro's commit scripts: a read that names one passes, every launch is refused", () => {
  const F = "skills/autonomous/scripts/sp-commit.ps1";
  for (const [tool, c] of [["Bash", `cd x && grep -n Fail ${F}`], ["Monitor", `tail -f ${F}`], ["Bash", `git status; tail -5 ${F} | cat`], ["Bash", `true && git log -- ${F}`], ["Bash", `powershell -Command "Get-Content ${F}"`], ["PowerShell", `Get-Content ${F}; Select-String x ${F}`], ["Bash", `ls && echo "powershell -File sp-commit.ps1"`]])
    assert.equal(ask("guard-vc.mjs", tool, c).d, null, c);
  for (const [tool, c] of [["Bash", `grep x ${F} && powershell -File ${F}`], ["Bash", `cat ${F}; pwsh ${F}`], ["PowerShell", `Get-Content x; & "${F}" -Message m`], ["PowerShell", `.\\sp-merge.ps1 -Step push`], ["Bash", `echo $(powershell -File ${F})`], ["Bash", `cat <(powershell -File ${F})`], ["Bash", `powershell -Command "Get-Content x; & ${F}"`], ["PowerShell", `Start-Process powershell -ArgumentList '-File','${F}'`], ["Monitor", `tail -f x | powershell -File ${F}`]])
    assert.equal(ask("guard-vc.mjs", tool, c).d, "deny", c);
  // what a read prints can be run too
  for (const c of [`echo "powershell -File ${F}" | bash`, `cat x "powershell -File ${F}" |& sh`, `echo 'powershell -File ${F}' > x.sh; bash x.sh`, `echo "powershell -File ${F}" | tee x.sh; bash x.sh`, `rg --pre powershell ${F}`])
    assert.equal(ask("guard-vc.mjs", "Bash", c).d, "deny", c);
});

test("watching a plan passes when it only reads, from Bash and Monitor alike; anything that could write it is refused", () => {
  const P = "work/plans/T-1.md";
  const reads = [`until grep -q 'approved' ${P}; do sleep 5; done; echo approved`, `while true; do grep -c x ${P}; sleep 5; done`, "inotifywait -m work/plans", `inotifywait -m -q -e modify --format '%e %f' ${P}`,
    `tail -f ${P} | grep --line-buffered approved`, `while true\ndo\n  if grep -q x ${P}; then echo yes; break; else echo no; fi\n  sleep 5\ndone`, `until ! grep -q TODO ${P}; do sleep 5; done`,
    "while true; do grep -l approved work/plans/*.md && exit 0; sleep 5; done", `while :; do if grep -q x ${P}; then continue; fi; sleep 5; done`];
  const writes = [`until grep -q x ${P}; do sleep 5; done; echo x >> ${P}`, `while true; do echo x > ${P}; sleep 5; done`, `while true; do cat ${P}; sleep 5; done > ${P}`, `while true; do sed -i s/a/b/ ${P}; done`, `until rm ${P}; do sleep 1; done`,
    `while read l; do rm ${P}; done`, `if true; then cp x ${P}; fi`, `do rm ${P}`, `while true; do tee ${P}; done`, `"do" cat ${P}`, `'while' cat ${P}`, `while true; do node x.mjs ${P}; sleep 5; done`, `inotifywait -m -o ${P} app`, `inotifywait -mo ${P} app`,
    `inotifywait --outfile=${P} app`, `inotifywait -d --outf ${P} app`, `for f in a; do cat ${P}; done`, `while true; do echo $(rm ${P}); done`, `while sleep 1; do find ${P} -delete; done`, `! rm ${P}`, `while "do" cat ${P}; do sleep 1; done`, `if true; then "if" cat ${P}; fi`, "while true; do sort work/plans/*.md; sleep 5; done", "while true; do rm work/plans/*.md; sleep 5; done", `while true; do cat ${P} | sh; done`, `while true; do cat ${P}; done & rm x`];
  for (const env of [{}, { MENDIX_AUTONOMOUS_RUN: "1" }]) for (const tool of ["Bash", "Monitor"]) {
    for (const c of reads) { const a = ask("require-approval.mjs", tool, c, { ws: AUTO, env }); assert.equal(a.d, null, `${tool}: ${c}\n${a.why}`); }
    for (const c of writes) { const a = ask("require-approval.mjs", tool, c, { ws: AUTO, env }); assert.equal(a.d, "deny", `${tool}: ${c}`); assert.match(a.why, /to watch one: tail -f/); }
  }
});

test("watching a file, a job or an address isn't refused by any check", () => {
  const watches = ["tail -f app/deployment/log.txt | grep --line-buffered ERROR", "tail -f run.log | grep -E --line-buffered 'reset|checkout|FAILED|yes'",
    "until curl -s localhost:8080 >/dev/null; do sleep 2; done; echo up", 'prev=""\nwhile true; do s=$(gh pr checks 123 --json name,bucket || true); [ "$s" != "$prev" ] && echo "$s"; prev=$s; sleep 30; done',
    "while true; do git status --short; sleep 5; done", "node watch-for-events.js", "inotifywait -m -q --format '%e %f' /watched/dir",
    { ws: { url: "wss://events.example.com/stream", protocols: ["v1"] } }, { ws: { url: "wss://events.example.com/git/reset?mxcli=exec" } }];
  for (const w of watches) for (const hook of hooksFor("Monitor")) for (const ws of [WS, AUTO]) {
    const a = ask(hook, "Monitor", w, { ws });
    assert.equal(a.d, null, `${hook}: ${JSON.stringify(w)}\n${a.why}`);
  }
});

test("a Monitor call with no command to read and no WebSocket is refused; one with both is read by its command", () => {
  for (const i of [{}, { script: "mxcli exec x.mdl" }, { command: ["git", "reset"] }, { command: null, ws: { url: "wss://x" } }, { ws: true, script: "x" }, { ws: {} }, { ws: "wss://x" }, { ws: { url: 5 } }, { ws: { url: "" } }]) {
    const a = ask("guard-exec.mjs", "Monitor", i);
    assert.equal(a.d, "deny", JSON.stringify(i)); assert.match(a.why, /couldn't find the command in this Monitor call/);
  }
  assert.match(ask("guard-exec.mjs", "Monitor", { command: "mxcli exec x.mdl", ws: { url: "wss://x" } }).why, /mxcli/);
});
