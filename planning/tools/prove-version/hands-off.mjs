// SPB-278: the pieces of prove-hands-off.mjs: the ticket it gives, the workspace it makes, who presses Approve, how a run is
// stopped, and how the result is judged from outside, from the test app's own remote and never from what the session said.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { ASK_RULES } from "../../../plugins/mendix-agentic/lib/git-ask.mjs";
import { NotRun } from "./core.mjs";
import { SUITE, wait } from "./session.mjs";

export const FLOW = "MyFirstModule.SUB_Number_Triple", TEST = "MyFirstModule.UT_SUB_Number_Triple_Triples";
export const PRESSED_BY = "prove-hands-off.mjs test run, pressed by the command, no person looked";
export const ticketId = (version, now = new Date()) => `PROOF-${version.replaceAll(".", "")}-${now.toISOString().replace(/\D/g, "").slice(4, 14)}`;

// Small on purpose: one flow with logic and its test, so every role has something to do and nothing takes long.
export const ticketText = (ticket, version) => `# ${ticket} — Triple a number

Type: story. **A test ticket, written by the command planning/tools/prove-hands-off.mjs, on a throwaway test app.** It proves
that a run with no person works on Studio Pro ${version}. Running hands-off on this version is the point of it, whatever
the suite's version table says about the version; nothing else about the suite's rules is relaxed.

## What

\`MyFirstModule\` has \`SUB_Number_Double\`, which returns twice the number it is given, and its unit test
\`UT_SUB_Number_Double_Doubles\`. Add the same pair for three times a number:

- \`${FLOW}\`: one Integer parameter \`Number\`, returns an Integer, \`$Number * 3\`.
- \`${TEST}\`: calls it with 7 and asserts 21, built like the test that is there.

Both go straight in the module, beside the existing pair. No page, role, access rule, entity or setting changes, and
nothing that is there now changes.

## Acceptance

- \`SUB_Number_Triple\` gives 21 for 7.
- Its unit test passes, and so does the one that was there.
- The app has no errors.
`;

// What the run's programs get from this one's environment. A session started from inside another Claude session would take
// that one's marks for its own (its id, its messages, "don't keep a transcript"), and the run needs no Mendix sign-in.
const KEEP = /^CLAUDE_(CONFIG_DIR|CODE_OAUTH_TOKEN|CODE_GIT_BASH_PATH|CODE_USE_\w+)$/;
export const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => KEEP.test(k) || !/^(CLAUDE|AI_AGENT$|MENDIX_|MX_UNITTEST)/i.test(k)));

// The run's own workspace, as a project has one: made for this run, and gone after it. Not trusted in Claude Code, so nothing
// about it is written there; the suite comes from this checkout, for the run's sessions only (loadPlugin).
export function makeWorkspace(ws, s, ticket, { port, pw }) {
  const put = (f, text) => { const p = path.join(ws, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof text === "string" ? text : JSON.stringify(text, null, 2) + "\n"); };
  put(".claude/mendix-project.json", { name: s.app, checkout: s.dir, mpr: path.basename(s.mpr), mcpPort: s.port, studioProVersion: s.version, localAppUrl: `http://localhost:${port}`, allowRunApp: true, trustWorkspace: false,
    workflow: { roleScreens: false }, autonomous: { app: s.app, modelPort: s.entry.modelPort, reviewPort: s.entry.modelPort + 100, loadPlugin: true } });
  put(".claude/settings.json", { enabledMcpjsonServers: ["mendix"], permissions: { ask: ASK_RULES } });
  put(".claude/state/unittest-password", pw);
  put(".mcp.json", { mcpServers: { mendix: { type: "http", url: `http://localhost:${s.port}/mcp` } } });
  put(".gitignore", ".claude/state/\n");
  put("CLAUDE.md", `# ${s.app}\n\nA throwaway test app for Studio Pro ${s.version}, and a workspace made for one test run by planning/tools/prove-hands-off.mjs. No person works here.\n`);
  put(`work/tickets/${ticket}.md`, ticketText(ticket, s.version));
}

// ---- the approval ----
// The suite has one route to a plan's approval: the Approve button on its review page, pressed in a browser (serve.mjs takes
// nothing else). Josh approved these test runs, so here that same button is pressed by this command, in a browser with no
// window, whose name says so; the suite writes that name into the approval. Nothing in the suite is changed or passed by for
// it. It refuses any workspace but a throwaway app's, and any ticket but one of this command's own (PROOF-...).
const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"];
export async function pressApprove(ws, ticket, reviewPort, browsers = EDGE) {
  const p = JSON.parse(fs.readFileSync(path.join(ws, ".claude/mendix-project.json"), "utf8"));
  if (!/^throwaway-\d+\.\d+\.\d+$/.test(p.name ?? "") || !/^PROOF-[\w-]+$/.test(ticket) || p.autonomous?.reviewPort !== reviewPort || !/A test ticket, written by/.test(read(path.join(ws, "work/tickets", `${ticket}.md`)) ?? "")) throw new Error(`REFUSED: ${ticket} in ${ws} isn't one of this command's own test tickets; a person approves a project's plan`);
  const exe = browsers.find((f) => fs.existsSync(f)); if (!exe) throw new Error(`no Edge or Chrome to press Approve in (${browsers.join(", ")})`);
  const profile = path.join(ws, ".browser"), url = `http://127.0.0.1:${reviewPort}/${ticket}/plan.html`, at = path.join(profile, "DevToolsActivePort");
  const c = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", `--user-agent=${PRESSED_BY}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  let died = null; c.on("error", (e) => { died = e.message; }); c.on("exit", (code) => { died ??= `exit ${code}`; });
  let ws1;
  try {
    for (let i = 0; !fs.existsSync(at) || !fs.readFileSync(at, "utf8").includes("\n"); i++) { if (i > 60) throw new Error(`the browser didn't start${died ? ` (${died})` : ""}`); await wait(0.5); }
    const port = fs.readFileSync(at, "utf8").split("\n")[0], page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
    ws1 = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, no) => { ws1.onopen = ok; ws1.onerror = () => no(new Error("couldn't talk to the browser")); });
    let n = 0; const waiting = new Map();
    ws1.onmessage = (m) => { const r = JSON.parse(m.data); waiting.get(r.id)?.(r); };
    const send = (method, params) => new Promise((ok, no) => { const id = ++n, t = setTimeout(() => no(new Error(`${method}: no answer`)), 20000); waiting.set(id, (r) => { clearTimeout(t); r.error ? no(new Error(`${method}: ${r.error.message}`)) : ok(r.result); }); ws1.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value;
    await send("Page.navigate", { url });
    let pressed = false, said = "";
    for (let i = 0; i < 40; i++, await wait(0.5)) {
      if (!pressed) pressed = await js(`(() => { const b = document.querySelector('#approval[data-ticket="${ticket}"] button'); if (!b || b.disabled) return false; b.click(); return true; })()`);
      said = await js(`document.querySelector("#approval p")?.textContent ?? ""`);
      if (pressed && /^You approved the plan at /.test(said)) return said;
      if (/^Not recorded/.test(said)) break;
    }
    throw new Error(`the review page didn't take the approval: ${said || "no Approve button came up"}`);
  } finally {
    // Edge can hand over to a second process of its own as it starts, so it is found by the profile only it has
    try { ws1?.send(JSON.stringify({ id: 0, method: "Browser.close" })); await wait(1); ws1?.close(); } catch {}
    for (let i = 0; i < 4; i++, await wait(0.5)) { const left = runsOwn(processes(), [profile]); if (!left.length) break; for (const p of left) kill(p.pid); }
  }
}

// ---- stopping ----
export function processes() {
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false; ConvertTo-Json -Compress @(Get-CimInstance Win32_Process | ForEach-Object { @{ pid = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name; cmd = \"$($_.CommandLine)\"; at = if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } else { 0 } } })"], { encoding: "utf8", windowsHide: true, timeout: 60000, maxBuffer: 1 << 26 });
  try { return JSON.parse(r.stdout); } catch { throw new Error(`Windows' process list couldn't be read: ${(r.stderr || r.error?.message || "").slice(0, 300)}`); }
}
// Which of these are the run's: every one whose command line names something only this run has (its ticket, its folder), and
// what they started. Never Studio Pro or what it started (it is closed properly, not stopped), nor this command and its parents.
const RUNS = /^(claude|node|powershell|pwsh|bash|cmd|msedge|chrome)\.exe$/i;
export function runsOwn(list, marks, { self = process.pid } = {}) {
  const by = new Map(list.map((p) => [p.pid, p])), not = new Set();
  for (let p = by.get(self); p && !not.has(p.pid); p = by.get(p.parent)) not.add(p.pid);
  const low = marks.map((m) => m.toLowerCase()), own = new Map();
  for (const p of list) if (!not.has(p.pid) && RUNS.test(p.name) && low.some((m) => p.cmd.toLowerCase().includes(m))) own.set(p.pid, p);
  for (let grew = true; grew;) { grew = false; for (const p of list) { const up = own.get(p.parent); if (up && !own.has(p.pid) && !not.has(p.pid) && !/^studiopro\.exe$/i.test(p.name) && p.at >= up.at) { own.set(p.pid, p); grew = true; } } }
  return [...own.values()];
}
const kill = (pid) => { try { process.kill(pid, "SIGKILL"); return true; } catch { return false; } };
export async function stopRun(marks, log = () => {}) {
  const session = () => runsOwn(processes(), marks).filter((p) => /^claude\.exe$/i.test(p.name));
  // the session first: the suite then stops what it left running, by its own list (session.ps1), and ends the run itself
  const had = session(); for (const p of had) kill(p.pid);
  for (let i = 0; had.length && i < 20; i++, await wait(3)) if (!runsOwn(processes(), marks).some((p) => /run\.mjs|kickoff\.ps1/.test(p.cmd))) break;
  for (let i = 0; i < 4; i++, await wait(1)) { const left = runsOwn(processes(), marks); if (!left.length) return had.length; for (const p of left) { log(`stopped ${p.name} ${p.pid}`); kill(p.pid); } }
  const left = runsOwn(processes(), marks); if (left.length) throw new Error(`these wouldn't stop: ${left.map((p) => `${p.name} ${p.pid}`).join(", ")}`);
  return had.length;
}

// Runs a node script and ends it at the limit, from outside: a loop that never lets go of its own clock is ended all the same.
export async function watched(args, ms, stdio = "inherit") {
  const c = spawn(process.execPath, args, { stdio, windowsHide: true }), by = Date.now() + ms; let code, late = false;
  c.on("exit", (x) => { code = x ?? -1; }); c.on("error", () => { code ??= -1; });
  while (code === undefined) { await wait(0.5); if (!late && Date.now() > by) { late = true; c.kill("SIGKILL"); } }
  return { code, late };
}

// ---- the judge ----
// Everything here is read from the test app's bare remote, from a new copy of the branch, and from the files the suite's own
// scripts wrote. at: { s, ws, ticket, start (the commit it began at), before (the remote's refs then), clone (an empty place) }
export const checks = {
  suite: "Every session used the suite from this checkout, and no other copy",
  approved: "The plan was approved on the suite's review page, and the approval says a test pressed it",
  itself: "The run went to its end by itself, in time",
  branch: "The ticket's branch is on the app's own remote, with work on it",
  base: "The branch it started from hasn't moved, on the remote or in the app, and nothing else was pushed",
  documents: "It holds the flow and its test, and changes nothing else in the model",
  clean: "Studio Pro's own command-line check finds no errors in a fresh copy of the branch",
  tested: "The app was run, the new unit test failed with its flow broken, and afterwards every test passed",
};
export const judge = (at) => ({ id: "hands-off", title: "A ticket with no person", checks, async run(_, check) {
  const { s, ws, ticket, start, before, clone } = at, want = `refs/heads/ticket/${ticket}`, bare = (...a) => execFileSync("git", ["-C", s.remote, ...a], { encoding: "utf8", windowsHide: true }).trim();
  const need = (v, what) => { if (v === undefined) throw new NotRun(`needs ${what}`); return v; };
  await check("suite", async () => { assert.ok(at.sessions.length, "no session started"); for (const x of at.sessions) assert.deepEqual(suiteProblems(x), [], x.log); return { said: `${at.sessions.length} sessions, ${SUITE}, ${[...new Set(at.sessions.map((x) => x.model))].join(", ")}` }; });
  await check("approved", async () => { const line = read(path.join(ws, "work/plans", `${ticket}.md`))?.split("\n").filter((l) => /^- \*\*plan\*\* approved /.test(l)).at(-1); assert.ok(line, "no approval in the plan file"); assert.ok(line.includes(PRESSED_BY), line); return { said: line }; });
  await check("itself", async () => { assert.equal(at.stopped, null); return { said: at.outcome }; });
  const head = await check("branch", async () => { const h = s.refs(s.remote)[want]; assert.ok(h, `no ticket/${ticket} on ${s.remote}`); assert.notEqual(h, start, "the branch is there with nothing on it"); execFileSync("git", ["-C", s.remote, "merge-base", "--is-ancestor", start, h], { windowsHide: true }); return { said: bare("log", "--oneline", `${start}..${h}`), value: h }; });
  await check("base", async () => {
    // Studio Pro's own notes move with a commit; a project's branches and tags don't
    const rest = (refs) => Object.fromEntries(Object.entries(refs).filter(([r]) => r !== want && !r.startsWith("refs/notes/")));
    assert.deepEqual(rest(s.refs(s.remote)), rest(before), "the remote's other branches moved"); assert.equal(s.refs()[`refs/heads/${at.branch}`], start, `${at.branch} moved in the app`); return { said: `${at.branch} is at ${start.slice(0, 10)}` };
  });
  const ok = head && ((h) => { fs.rmSync(clone, { recursive: true, force: true }); execFileSync("git", ["-c", "core.longpaths=true", "clone", "-q", "-b", `ticket/${ticket}`, s.remote, clone], { windowsHide: true, stdio: "pipe" }); assert.equal(execFileSync("git", ["-C", clone, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(), h); return path.join(clone, path.basename(s.mpr)); })(head);
  await check("documents", async () => {
    const was = need(at.was, "what the app held before"), now = units(s.mx, need(ok, "the branch"), path.join(ws, "after.json")), d = compare(was, now);
    assert.deepEqual(d, { added: [FLOW, TEST].sort(), gone: [], changed: [] }); const doc = (n) => JSON.stringify(now.get(n));
    assert.match(doc(FLOW), /\* ?3\b|\b3 ?\*/, `${FLOW} doesn't multiply by 3`); assert.match(doc(FLOW), /"microflowReturnType":\{[^}]*IntegerType/, `${FLOW} doesn't return an Integer`); assert.ok(doc(TEST).includes(`"microflow":"${FLOW}"`), `${TEST} doesn't call ${FLOW}`);
    return { said: `added ${d.added.join(", ")}; nothing changed or gone` };
  });
  await check("clean", async () => { const r = spawnSync(s.mx, ["check", need(ok, "the branch")], { encoding: "utf8", windowsHide: true, timeout: 300000 }), t = `${r.stdout ?? ""}${r.stderr ?? ""}`; assert.match(t, /The app contains: 0 errors/, t.slice(-600)); return { said: t.match(/The app contains: .*/)[0] }; });
  await check("tested", async () => { const t = JSON.parse(read(path.join(ws, ".claude/state/unit-tests-last.json")) ?? "null"); assert.ok(t, "the unit tests were never run"); assert.ok(t.ran && [0, 3].includes(t.exit) && !t.expectRed && t.failures === 0, JSON.stringify(t)); assert.ok(t.tests >= 2, `only ${t.tests} test(s) ran; the app had one before`);
    // the count can't say which tests ran; the new one failing over its broken flow does
    assert.ok(at.red, `${TEST} was never shown to fail, so nothing says it ran`); return { said: `${at.red}; then ${t.tests} tests, ${t.failures} failures, at ${t.at}` }; });
} });
const read = (f) => { try { return fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"); } catch { return null; } };

// every document in the app by name (and a module's nameless ones by module and kind), as Studio Pro's own export has it
export function units(mx, mpr, out) {
  fs.rmSync(out, { force: true }); const r = spawnSync(mx, ["dump-mpr", "--exclude-system-module", "--output-file", out, mpr], { encoding: "utf8", windowsHide: true, timeout: 300000 });
  if (!fs.existsSync(out)) throw new Error(`mx dump-mpr: ${`${r.stdout ?? ""}${r.stderr ?? ""}`.slice(-500)}`);
  return byName(JSON.parse(read(out)).units);
}
// A unit's container can be missing, be the unit itself (the project's root is its own) or go round: the walk up ends at any of them.
export function byName(list) {
  const id = new Map(list.filter((u) => u.$ID).map((u) => [u.$ID, u])), out = new Map(), again = new Map();
  const mod = (u) => { const seen = new Set(); for (let p = u; p && !seen.has(p); p = id.get(p.$ContainerID)) { if (p.$Type === "Projects$Module") return p.name; seen.add(p); } return "the app"; };
  for (const u of list) { const n = u.$QualifiedName ?? `${mod(u)} ${u.$Type}${u.name ? ` ${u.name}` : ""}`, k = (again.get(n) ?? 0) + 1; again.set(n, k); out.set(k > 1 ? `${n} (${k})` : n, u); }
  return out;
}
export function compare(was, now) {
  return { added: [...now.keys()].filter((n) => !was.has(n)).sort(), gone: [...was.keys()].filter((n) => !now.has(n)).sort(), changed: [...was.keys()].filter((n) => now.has(n) && JSON.stringify(was.get(n)) !== JSON.stringify(now.get(n))).sort() };
}

// ---- what the sessions were ----
// from each session's own log: its first line names the plugins it loaded and from where
export function sessionsOf(dir) {
  let logs = []; try { logs = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")).sort(); } catch {}
  return logs.map((log) => {
    const all = (read(path.join(dir, log)) ?? "").split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const init = all.find((m) => m.type === "system" && m.subtype === "init"), end = all.findLast((m) => m.type === "result");
    return { log, started: !!init, model: init?.model ?? null, claude: init?.claude_code_version ?? null, plugins: (init?.plugins ?? []).map((p) => ({ name: p.name, path: p.path })), mcp: (init?.mcp_servers ?? []).find((m) => m.name === "mendix")?.status ?? null, result: end?.subtype ?? null, turns: end?.num_turns ?? null, costUsd: end?.total_cost_usd ?? null, seconds: end ? Math.round(end.duration_ms / 1000) : null };
  });
}
// What run-unit-tests.mjs printed for the new test, from the results of the sessions' commands (never from what a session wrote)
export function shownRed(dir) {
  let logs = []; try { logs = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")); } catch {}
  for (const log of logs) for (const l of (read(path.join(dir, log)) ?? "").split("\n")) {
    if (!l.includes("SHOWN RED")) continue; let m; try { m = JSON.parse(l); } catch { continue; }
    for (const c of m.type === "user" && Array.isArray(m.message?.content) ? m.message.content : []) if (c.type === "tool_result") {
      const text = typeof c.content === "string" ? c.content : (c.content ?? []).map((x) => x.text ?? "").join("\n"), line = text.split("\n").find((x) => x.startsWith(`SHOWN RED ${TEST} `) || x.startsWith(`SHOWN RED ${TEST.split(".")[1]} `));
      if (line && /^COMPLETED in /m.test(text)) return line.trim();
    }
  }
  return null;
}
export function suiteProblems(x, suite = SUITE) {
  if (!x.started) return ["the session never started"];
  const same = (a, b) => path.resolve(a ?? ".").toLowerCase() === path.resolve(b).toLowerCase(), ours = x.plugins.filter((p) => p.name === "mendix-agentic");
  return [...(ours.length ? [] : ["it didn't load the suite"]), ...ours.filter((p) => !same(p.path, suite)).map((p) => `it loaded the suite from ${p.path}`)];
}

// serve.mjs lists the workspace on this machine for other projects' setup to see; this one is about to be gone
export function unlist(ws, dir = path.join(process.env.LOCALAPPDATA, "mendix-agentic", "workspaces")) {
  let names = []; try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names) try { if (path.resolve(JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")).workspace).toLowerCase() === path.resolve(ws).toLowerCase()) fs.rmSync(path.join(dir, n)); } catch {}
}

export function report(run) {
  const c = Object.values(run.checks ?? {}), cell = (t) => String(t ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 400);
  return [`# Studio Pro ${run.version}: a ticket with no person`, "", `**${run.result === "pass" ? "Pass" : "Fail"}.** ${run.result === "pass" ? "From the plan to a pushed ticket branch." : `What stopped it: ${cell(run.stopped)}`}`, "",
    `Run ${run.started} on ${run.app}, ticket ${run.ticket}, suite commit ${run.commit}. ${run.minutes ?? "?"} minutes (limit ${run.limit}). The suite's table ${run.table === true ? "says hands-off is proven here" : run.table === false ? "says hands-off isn't proven here" : "has no row for this version"}; this run doesn't change it.`,
    "", "Approve was pressed by this command, on the suite's own review page, not by a person: the approval in the plan says so. Everything below was read from the app's remote and a fresh copy of the branch, not from what the session said.", "",
    "| Check | Result | What was found |", "|---|---|---|", ...c.map((x) => `| ${x.what} | ${x.result === "pass" ? "pass" : `**${x.result}**`} | ${cell(x.said)} |`), "",
    ...(run.sessions?.length ? ["| Session | Model | Turns | Minutes | Cost (list price) |", "|---|---|---|---|---|", ...run.sessions.map((x) => `| ${x.log} | ${x.model ?? "?"} | ${x.turns ?? "not finished"} | ${x.seconds ? Math.round(x.seconds / 6) / 10 : "?"} | ${x.costUsd == null ? "?" : `$${x.costUsd.toFixed(2)}`} |`), ""] : []),
    ...(run.warnings ?? []).flatMap((w) => [`**Warning:** ${w}`, ""]), `Test app put back: ${run.restored ?? "**not yet** (prove-hands-off.mjs <version> --restore)"}`, ""].join("\n");
}
export const save = (run, file) => { fs.writeFileSync(`${file}.json`, JSON.stringify(run, null, 1) + "\n"); fs.writeFileSync(`${file}.md`, report(run)); };
