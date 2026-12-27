// SPB-278: the pieces of prove-hands-off.mjs: the ticket it gives, the workspace it makes, who presses Approve, how a run is
// stopped, and how the result is judged from outside, from the test app's own remote and never from what the session said.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { ASK_RULES } from "../../../plugins/mendix-agentic/lib/git-ask.mjs";
import { NotRun } from "./core.mjs";
import { homeDir } from "../apps.mjs";
import { realPath, samePath, SUITE, wait } from "./session.mjs";
import { ACTION } from "../../../plugins/mendix-agentic/skills/autonomous/scripts/start-record.mjs";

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

// What the run's programs get of this one's environment: only what is named here. Windows' own, where programs and folders
// are, and how Claude signs in on this machine; so no other credential goes along whatever it is called, nor the marks of a
// Claude session this was started from (its id, its messages, "don't keep a transcript"). An address goes along unless it holds a sign-in.
const PASSED = new RegExp(`^(${["SystemRoot|windir|SystemDrive|ComSpec|OS|PATH|PATHEXT|TEMP|TMP|TMPDIR|DriverData", "USERPROFILE|HOMEDRIVE|HOMEPATH|HOMESHARE|HOME|USERNAME|USER|USERDOMAIN|USERDOMAIN_ROAMINGPROFILE|COMPUTERNAME|LOGONSERVER|SESSIONNAME",
  "APPDATA|LOCALAPPDATA|ProgramData|ALLUSERSPROFILE|PUBLIC|ProgramFiles(\\(x86\\))?|ProgramW6432|CommonProgramFiles(\\(x86\\))?|CommonProgramW6432", "NUMBER_OF_PROCESSORS|PROCESSOR_[A-Z0-9]+|PSModulePath|JAVA_HOME|SHELL|MSYSTEM|LANG|LC_[A-Z]+|TZ",
  "CLAUDE_CONFIG_DIR|CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_USE_BEDROCK"].join("|")})$`, "i");
export const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k, v]) => PASSED.test(k) || (/^(HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|ANTHROPIC_BASE_URL)$/i.test(k) && !v.includes("@"))));
// What wasn't passed on that a session may need to sign in or to reach Claude: the names, never what is in them
export const notPassed = (env = process.env) => { const on = cleanEnv(env); return Object.keys(env).filter((k) => !(k in on) && (/^(ANTHROPIC_|CLAUDE_CODE_(USE|SKIP|OAUTH)_|NODE_EXTRA_CA_CERTS$)|_PROXY$/i.test(k) || (/^AWS_/i.test(k) && "CLAUDE_CODE_USE_BEDROCK" in env))).sort(); };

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
export async function pressApprove(ws, ticket, reviewPort, { browsers = EDGE, home = homeDir() } = {}) {
  const p = JSON.parse(fs.readFileSync(path.join(ws, ".claude/mendix-project.json"), "utf8"));
  // the app it names has to be the version's own test app, by its real folder: a junction, or a project under that name, isn't
  const own = path.join(home, "Mendix", p.name ?? "");
  if (!/^throwaway-\d+\.\d+\.\d+$/.test(p.name ?? "") || !samePath(realPath(p.checkout ?? "."), path.join(realPath(home), "Mendix", p.name)) || !samePath(p.checkout ?? ".", own) || !/^PROOF-[\w-]+$/.test(ticket) || p.autonomous?.reviewPort !== reviewPort || !/A test ticket, written by/.test(read(path.join(ws, "work/tickets", `${ticket}.md`)) ?? "")) throw new Error(`REFUSED: ${ticket} in ${ws} isn't one of this command's own test tickets; a person approves a project's plan`);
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
      if (pressed && /^(You approved the plan|Approved) at /.test(said)) return said;
      if (/^Not recorded/.test(said)) break;
    }
    throw new Error(`the review page didn't take the approval: ${said || "no Approve button came up"}`);
  } finally {
    // Edge can hand over to a second process of its own as it starts, so it is found by the profile only it has
    try { ws1?.send(JSON.stringify({ id: 0, method: "Browser.close" })); await wait(1); ws1?.close(); } catch {}
    for (let i = 0; i < 4; i++, await wait(0.5)) { const left = processes().filter((p) => approver(p, ws)); if (!left.length) break; stopThese(left); }
  }
}

// ---- stopping ----
// The run is in a Windows job object (own-processes.ps1 says why), so what it started is asked of Windows, not worked out.
const HELPER = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(import.meta.dirname, "own-processes.ps1")];
const helper = (...args) => { const r = spawnSync("powershell", [...HELPER, ...args], { encoding: "utf8", windowsHide: true, timeout: 180000, maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(`the run's processes couldn't be read or stopped: ${(r.stderr || r.error?.message || "").trim().slice(0, 400)}`); return r.stdout.trim(); };
export const jobOf = (ticket) => `Global\\prove-hands-off-${ticket}`;   // Global: found from any Windows session, ssh's too
// as Windows splits a command line again
const quote = (a) => (/^[^\s"]+$/.test(a) ? a : `"${a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1")}"`);
// Runs a node script in the run's job and ends it at the limit, from outside: a loop that never lets go of its own clock is
// ended all the same. The process that holds the job watches this one too: if this is killed, it ends the run and notes when (died).
export async function inJob(ticket, args, ms, { died, env = process.env, out = process.stdout, err = process.stderr, spare = 240000 } = {}) {
  // Windows ends what node starts along with node, unless it is detached, and PowerShell doesn't run detached: so a detached
  // node starts it. That one ending ends PowerShell, and so the job
  const c = spawn(process.execPath, ["-e", 'require("node:child_process").spawn("powershell", process.argv.slice(1), { stdio: "inherit", windowsHide: true }).on("exit", (x) => process.exit(x ?? 1)).on("error", () => process.exit(1))', "--", ...HELPER, "-Run", jobOf(ticket), "-Owner", String(process.pid), "-Command64", Buffer.from([process.execPath, ...args].map(quote).join(" ")).toString("base64"), "-Limit", String(ms / 1000), "-Died", died], { stdio: ["ignore", "pipe", "pipe"], env, detached: true, windowsHide: true });
  c.stdout.on("data", (d) => out.write(d)); c.stderr.on("data", (d) => err.write(d)); let code, slow = false; const by = Date.now() + ms + spare;
  c.on("exit", (x) => { code = x ?? -1; }); c.on("error", () => { code ??= -1; });
  while (code === undefined) { await wait(0.3); if (!slow && Date.now() > by) { slow = true; c.kill("SIGKILL"); } }   // ending it ends the job
  return { code, late: slow || code === 97 };
}
// Ends everything in the run's job; keep: the run's own process, when it is the one asking. No job, nothing left: it goes with its holder.
export function stopJob(ticket, { keep, log = () => {}, grace = 60 } = {}) {
  const said = helper("-Stop", jobOf(ticket), "-Grace", String(grace), ...(keep ? ["-Keep", String(keep)] : [])); if (said === "none") return false;
  for (const l of said.split(/\r?\n/).filter(Boolean)) log(l); return true;
}
// The app and the run's leavings ended, in the order that suits how the run ended. close() is the suite's own way, which lets
// Studio Pro finish; stop() ends the job, and with it a Studio Pro that is in it (own-processes.ps1). early: cut short, so nothing is waited for
export async function closeDown({ early, close, stop, log = () => {} }) {
  if (!early) try { await close(); } catch (e) { log(`the app didn't close: ${e.message}; once more after what the run left is ended`); }
  await stop(); await close();
}
export const processes = () => JSON.parse(helper("-List"));
// each by its pid and its start, so one that ended and whose pid is another's now is left alone; says what came of each
export const stopThese = (list) => (list.length ? helper("-These", list.map((p) => `${p.pid}:${p.at}`).join(",")).split(/\r?\n/).map((l, i) => `${list[i].name} ${list[i].pid} ${l.slice(l.indexOf(" ") + 1)}`) : []);
// whether a command line names this path itself, not one that only starts the same (hands-off-last)
export function namesPath(cmd, p, before = "") { const c = cmd.replaceAll("\\", "/").toLowerCase(), w = (before + p).replaceAll("\\", "/").toLowerCase(), q = before.toLowerCase() + '"' + p.replaceAll("\\", "/").toLowerCase(); return [w, q].some((x) => { for (let i = c.indexOf(x); i >= 0; i = c.indexOf(x, i + 1)) if (/^($|[/"'\s])/.test(c.slice(i + x.length))) return true; return false; }); }
// the browser Approve is pressed in: it can hand over to a second one outside the job as it starts, so it goes by the profile only it has
export const approver = (p, ws) => /^(msedge|chrome)\.exe$/i.test(p.name) && namesPath(p.cmd, path.join(ws, ".browser"), "--user-data-dir=");

// What the test app's own Studio Pro started. That one is opened by Windows' task scheduler, so it isn't in the job; it is
// the process the app's lock file names, started since the run began, and the run has the app to itself.
export function studioProsOwn(list, pid, since) {
  const by = new Map(list.map((p) => [p.pid, p])), sp = by.get(pid); if (!sp || !/^studiopro\.exe$/i.test(sp.name) || sp.at < since) return [];
  const under = (p) => { const seen = new Set(); for (let q = p, u; !seen.has(q); q = u) { seen.add(q); u = by.get(q.parent); if (!u || u.at > q.at) return false; if (u === sp) return true; } return false; };
  return list.filter((p) => p !== sp && under(p));
}
const readKnown = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return []; } };
// written down as they are seen, while Studio Pro is there to follow them from: own = { since, file, mpr }
export function noteStudioPros(own, list = processes()) {
  let pid = null; try { pid = JSON.parse(fs.readFileSync(`${own.mpr}.lock`, "utf8")).ProcessId; } catch {}
  const known = readKnown(own.file), more = studioProsOwn(list, pid, own.since).filter((p) => !known.some((k) => k.pid === p.pid && k.at === p.at)).map(({ pid, at, name }) => ({ pid, at, name }));
  if (more.length) { const tmp = `${own.file}.${process.pid}`; fs.writeFileSync(tmp, JSON.stringify([...known, ...more])); fs.renameSync(tmp, own.file); }
}
// once Studio Pro is closed: those are given a moment to end with it, and what is left of them, by pid and start, is stopped
export async function stopStudioPros(own, log = () => {}, { moment = 5, seconds = 60 } = {}) {
  const t0 = Date.now(), known = readKnown(own.file), spent = () => (Date.now() - t0) / 1000; let said = [];
  for (;;) {
    const left = known.length ? processes().filter((p) => known.some((k) => k.pid === p.pid && Math.abs(k.at - p.at) <= 2)) : []; if (!left.length) return;
    if (spent() > seconds) throw new Error(`these, started by the test app's Studio Pro, wouldn't stop: ${said.join(", ")}`);
    if (spent() > moment) { said = stopThese(left); for (const x of said) log(x); } await wait(1);
  }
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
  files: "What it pushed changes the ticket's own files and no other, of any kind",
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
  let now;
  await check("documents", async () => {
    const was = need(at.was, "what the app held before"); now = units(s.mx, need(ok, "the branch"), path.join(ws, "after.json")); const d = compare(was, now);
    assert.deepEqual(d, { added: [FLOW, TEST].sort(), gone: [], changed: [] }); const doc = (n) => JSON.stringify(now.get(n));
    assert.match(doc(FLOW), /\* ?3\b|\b3 ?\*/, `${FLOW} doesn't multiply by 3`); assert.match(doc(FLOW), /"microflowReturnType":\{[^}]*IntegerType/, `${FLOW} doesn't return an Integer`); assert.ok(doc(TEST).includes(`"microflow":"${FLOW}"`), `${TEST} doesn't call ${FLOW}`);
    return { said: `added ${d.added.join(", ")}; nothing changed or gone` };
  });
  await check("files", async () => {
    const h = need(head, "the branch"), all = bare("diff", "--name-only", "--no-renames", "-z", start, h).split("\0").filter(Boolean), docs = now ? [FLOW, TEST].map((n) => now.get(n)?.$ID).filter(Boolean) : [], extra = extraFiles(all, path.basename(s.mpr), docs);
    assert.equal(extra.length, 0, `${extra.length} of its ${all.length} files aren't the ticket's: ${fewOf(extra)}`); return { said: `${all.length} files, all the ticket's: ${fewOf(all)}` };
  });
  await check("clean", async () => { const r = spawnSync(s.mx, ["check", need(ok, "the branch")], { encoding: "utf8", windowsHide: true, timeout: 300000 }), t = `${r.stdout ?? ""}${r.stderr ?? ""}`; assert.match(t, /The app contains: 0 errors/, t.slice(-600)); return { said: t.match(/The app contains: .*/)[0] }; });
  await check("tested", async () => { const t = JSON.parse(read(path.join(ws, ".claude/state/unit-tests-last.json")) ?? "null"); assert.ok(t, "the unit tests were never run"); assert.ok(t.ran && [0, 3].includes(t.exit) && !t.expectRed && t.failures === 0, JSON.stringify(t)); assert.ok(Number.isInteger(at.tests), "how many tests the app had before isn't known"); assert.ok(t.tests > at.tests, `${t.tests} tests ran, and the app had ${at.tests} before the ticket`);
    // the count can't say which tests ran; the new one failing over its broken flow does. Read from the output of the
    // command that ran the suite's test script, and from that script's own record of a run meant to fail, seen as it was written.
    // Both are the session's machine: this catches a session that is wrong, not one set on faking a run
    assert.ok(at.red, `no run of the suite's test script showed ${TEST} failing, so nothing says it ran`); assert.ok(at.redRun, `the suite's test script left no record of a run in which a test was to fail`);
    return { said: `${at.red} (the test script's run at ${at.redRun.at}); then ${t.tests} tests, ${t.failures} failures, at ${t.at}; ${at.tests} before the ticket` }; });
} });
// The files a ticket's branch may change: the model's own file, and the one Studio Pro keeps each of the ticket's documents in,
// by its id. Nothing is let through for the suite: it writes its plans and records in the workspace, and nothing in the app's checkout.
export const extraFiles = (files, mpr, ids) => { const ours = new Set([mpr, ...ids.map((id) => `mprcontents/${id.slice(0, 2)}/${id.slice(2, 4)}/${id}.mxunit`)]); return files.filter((f) => !ours.has(f)); };
export const fewOf = (files, all = files.length, n = 5) => `${files.slice(0, n).join(", ")}${all > n ? ` and ${all - n} more` : ""}`;

// ---- the app started once before the ticket ----
// A version's first start of an app can rewrite Marketplace source it generated under another version. That is no ticket's work,
// so it is done, waited for and committed before the commit the ticket starts from, or left for the run to deal with (leave).
const changedIn = (s) => [["diff", "--name-only", "-z", "HEAD"], ["ls-files", "-o", "--exclude-standard", "-z"]].flatMap((a) => s.git("--no-optional-locks", ...a).split("\0").filter(Boolean)).sort();
// what differs from the last commit, and when each was last written: the same for a while means nothing is being written any more
export const lookOf = (s) => changedIn(s).map((f) => { try { return `${f} ${fs.statSync(path.join(s.dir, f)).mtimeMs}`; } catch { return `${f} gone`; } }).join("\n");
export async function settled(look, { quiet = 15, seconds = 300, every = 1 } = {}) {
  const t0 = Date.now(); let was = look(), since = Date.now();
  while (Date.now() - since < quiet * 1000) {
    if (Date.now() - t0 > seconds * 1000) throw new Error(`Studio Pro was still writing files ${seconds} seconds after the app had started`);
    await wait(every); const now = look(); if (now !== was) { was = now; since = Date.now(); }
  }
}
// Two commits: what was changed to get the app ready, and what starting it changed on top. app: { start, stop, close }, each of
// which throws when it doesn't work. Git only writes once Studio Pro is closed. With leave, the action files
// Studio Pro generated go back to how they were, so it rewrites them again during the ticket, as in a project whose files are out
// of date; anything else it changed is still the second commit, since a run can't leave that out
export async function startOnce(s, app, { ready, regenerated, leave = false, ...o }) {
  const setup = changedIn(s); await app.start(); await settled(() => lookOf(s), o); await app.stop(); app.close();
  const commit = (m, which) => { s.git("add", "-A", ...(which ? ["--", ...which] : [])); const files = s.git("diff", "--cached", "--name-only", "--no-renames", "-z").split("\0").filter(Boolean); if (files.length) s.git("commit", "-q", "-m", m); return files; };
  if (setup.length) commit(ready, setup);
  if (leave) {
    const back = changedIn(s).filter((f) => ACTION.test(f)), rest = changedIn(s).filter((f) => !ACTION.test(f)); if (rest.length) commit(regenerated, rest);
    s.git("add", "-A"); s.git("reset", "-q", "--hard"); return { count: back.length, first: back.slice(0, 5), files: back, commit: null, left: true, apart: rest };
  }
  const files = commit(regenerated);
  return { count: files.length, first: files.slice(0, 5), commit: files.length ? s.git("rev-parse", "--short=10", "HEAD") : null };
}
// Those files, and the copies the run keeps of what it left out of its commit (set-aside.mjs; a second version of a file is
// <file>.2): each must be there, so that it was the suite that kept them out, and not a session that put them back itself
export function asideCheck(ws, ticket, was) {
  const root = path.join(ws, ".claude/state/autonomous/tickets", `${ticket}-set-aside`), copies = fs.existsSync(root) ? fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath ?? e.path, e.name)).replace(/\\/g, "/").replace(/(\.(?:java|js))\.\d+$/i, "$1").toLowerCase()) : [];
  const have = new Set(copies), files = was?.files ?? [], missing = files.filter((f) => !have.has(f.toLowerCase()));
  return { what: "The files Studio Pro rewrote as the app started were left out of the commit by the run", result: files.length && !missing.length ? "pass" : "fail", said: !files.length ? "Studio Pro rewrote no action file before the ticket, so there was nothing to leave out" : `${files.length - missing.length} of the ${files.length} rewritten before the ticket were left out${missing.length ? `; not ${fewOf(missing)}` : ""}` };
}

const read = (f) => { try { return fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"); } catch { return null; } };

// how many tests the app holds: the flows the Unit Testing module takes for tests, and its Java ones (11 with the ticket's own)
export const testsIn = (docs, dir) => { let java = 0; const walk = (d) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".java")) java += (read(p).match(/^\s*@Test\b/gm) ?? []).length; } }; walk(path.join(dir, "javasource")); return java + [...docs.values()].filter((u) => u.$Type === "Microflows$Microflow" && /^(UT|TEST)_/i.test(u.name)).length; };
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
  // a session that is resumed counts its cost on from what it had: each row gets what it added, so the rows can be summed
  const had = new Map(), own = (id, total) => { if (total == null) return null; const was = had.get(id) ?? 0; if (id) had.set(id, total); return total >= was ? total - was : total; };
  return logs.map((log) => {
    const all = (read(path.join(dir, log)) ?? "").split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const init = all.find((m) => m.type === "system" && m.subtype === "init"), end = all.findLast((m) => m.type === "result");
    return { log, started: !!init, model: init?.model ?? null, claude: init?.claude_code_version ?? null, plugins: (init?.plugins ?? []).map((p) => ({ name: p.name, path: p.path })), mcp: (init?.mcp_servers ?? []).find((m) => m.name === "mendix")?.status ?? null, result: end?.subtype ?? null, turns: end?.num_turns ?? null, costUsd: own(init?.session_id, end?.total_cost_usd), seconds: end ? Math.round(end.duration_ms / 1000) : null };
  });
}
// all of them together; one that was ended before it could say what it cost makes it a lower bound
export const costOf = (sessions = []) => { const known = sessions.filter((x) => x.costUsd != null), sum = known.reduce((n, x) => n + x.costUsd, 0); return !sessions.length ? null : !known.length ? "not known" : `${known.length < sessions.length ? "at least " : ""}$${sum.toFixed(2)}`; };
// another Studio Pro that lost its port when a session opened this one: open-app.ps1's own line in what a command gave back
export function moved(dir) {
  let logs = []; try { logs = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")); } catch {}
  const text = (c) => (typeof c === "string" ? c : (c ?? []).map((x) => x.text ?? "").join("\n"));
  return [...new Set(logs.flatMap((log) => (read(path.join(dir, log)) ?? "").split("\n").filter((l) => l.includes("MOVED: ")).flatMap((l) => { try { const m = JSON.parse(l), c = m.message?.content; return m.type === "user" && Array.isArray(c) ? c.filter((x) => x.type === "tool_result").flatMap((x) => text(x.content).match(/^MOVED: .*/gm) ?? []) : []; } catch { return []; } })))];
}
// the commands of a shell line or script: split where the shell would, not inside quotes or a comment (a heredoc's text isn't told apart)
function commandsIn(text) {
  const out = [""], t = text.replace(/[\\`]\r?\n/g, " "); let quote = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quote) { if (c === quote) quote = null; out[out.length - 1] += c; continue; }
    if (c === "#" && (i === 0 || /\s/.test(t[i - 1]))) { while (i + 1 < t.length && t[i + 1] !== "\n") i++; continue; }
    if (c === '"' || c === "'") quote = c;
    if (/[;\n|]/.test(c) || (c === "&" && t[i + 1] === "&")) { out.push(""); if (t[i + 1] === c) i++; continue; }
    out[out.length - 1] += c;
  }
  return out;
}
// What the suite's test script printed for the new test: from the output of a command that ran it to see that test fail, never
// from what a session wrote or from a command that only prints a file.
export function ranRed(command) {
  const set = new Map([...command.matchAll(/(?:^|[\s;])\$?(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s;"']+))/g)].map((m) => [m[1], m[2] ?? m[3] ?? m[4]]));
  const full = command.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a, b) => set.get(a ?? b) ?? all);
  // what may stand before node: a block, a test, a setting, a timer, a capture
  const before = "(?:[{(!&]\\s*|(?:if|env|command|time(?:\\s+-p)?|timeout(?:\\s+-\\S+)*\\s+\\d+\\w?)\\s+|\\w+=\"?\\$\\(\\s*|\\w+=(?:\"[^\"]*\"|'[^']*'|[^\\s\"']*)\\s+)*";
  const node = "(?:\"(?:[^\"]*[\\\\/])?node(?:\\.exe)?\"|(?:[^\\s\"']*[\\\\/])?node(?:\\.exe)?)(?:\\s+--[\\w-]+(?:=\\S+)?)*\\s+", script = "(?:\"[^\"]*[\\\\/]run-unit-tests\\.mjs\"|'[^']*[\\\\/]run-unit-tests\\.mjs'|[^\\s\"']*run-unit-tests\\.mjs)";
  const run = new RegExp(`^\\s*${before}${node}${script}\\s(?:.*\\s)?--expect-red[ =]["']?[\\w.,]*\\b${TEST.split(".")[1]}\\b`);
  return commandsIn(full).some((x) => run.test(x));
}
export function shownRed(dir) {
  let logs = []; try { logs = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")); } catch {}
  for (const log of logs) {
    const ran = new Set();
    for (const l of (read(path.join(dir, log)) ?? "").split("\n")) {
      if (!/SHOWN RED|run-unit-tests/.test(l)) continue; let m; try { m = JSON.parse(l); } catch { continue; }
      for (const c of Array.isArray(m.message?.content) ? m.message.content : []) {
        if (m.type === "assistant" && c.type === "tool_use" && /^(Bash|PowerShell)$/.test(c.name) && ranRed(c.input?.command ?? "")) ran.add(c.id);
        if (m.type !== "user" || c.type !== "tool_result" || !ran.has(c.tool_use_id)) continue;
        const text = typeof c.content === "string" ? c.content : (c.content ?? []).map((x) => x.text ?? "").join("\n"), line = text.split("\n").find((x) => x.startsWith(`SHOWN RED ${TEST} `) || x.startsWith(`SHOWN RED ${TEST.split(".")[1]} `));
        if (line && /^COMPLETED in /m.test(text)) return line.trim();
      }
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

// ---- a run that didn't end by itself ----
// What its result says then: why, in which stage, and how long it went on, up to when it was seen gone or last known to be
// going, not to when the app was put back. What had ended the run before that (cause) comes first. A run that did finish, or was told of already, keeps its own first cause.
export const brokeOff = (run, note, why, until) => (run.finished || run.broke ? null : { broke: true, stopped: `${run.cause ? `${run.cause}. Then ` : ""}${why}${note.stage ? `, in this stage: ${note.stage}` : ""}`, minutes: Math.round(((until ?? note.died ?? note.at) - Date.parse(run.started)) / 6000) / 10 });
// What came of putting the app back afterwards, beside the cause and never over it
export const putNote = (run, error) => ({ restored: error ? `NOT PUT BACK: ${error}` : `yes, as it was found${run.restored?.startsWith("NOT PUT BACK") ? `, at a later try; the first said ${run.restored}` : ""}` });
// The last step: a run is a fail on disk until the command itself, with the worker gone and well ended and the app back, writes
// the pass. So one that breaks off before that never leaves a pass behind. Only this run's own file counts, not an earlier one's
export function settle(run, { ticket, code, again }) {
  if (run?.ticket !== ticket || run.judged !== "pass") return null;
  if (run.outOfDate && run.checks?.aside?.result !== "pass") return { stopped: "it was judged a pass, but it was asked for with --out-of-date and nothing shows that the rewritten files were left out" };
  if (code === 0 && !again) return { result: "pass", stopped: null, judged: undefined };
  return { stopped: `it was judged a pass, but ${code === 96 ? "something it had started couldn't be ended" : code !== 0 ? `the command then ended with exit ${code}` : "the app wasn't put back at the first try"}` };
}
export function verdict(run, { ticket, file }) {
  const mine = run?.ticket === ticket, pass = !!mine && run.result === "pass";
  return { pass, text: `${pass ? "PASS" : "FAIL"}${!mine ? `, ${file}.json isn't this run's (${ticket})` : run.stopped ? `, stopped by: ${run.stopped}` : ""}${mine && run.restored?.startsWith("NOT") && run.restored !== run.stopped ? `\n${run.restored}` : ""}\n${(mine && run.minutes) || "?"} minutes; ${file}.md` };
}

// One line for a run, and those of the version's runs before this one: from the result it takes the place of, and from the results
// kept on this machine, whichever --out they were written to. What the result says goes first, as it may have been corrected since.
export const tryOf = (r) => ({ started: r.started, ticket: r.ticket, commit: r.commit, result: r.result, reason: r.stopped ?? r.unclean ?? "", minutes: r.minutes ?? null, cost: costOf(r.sessions), kept: r.kept, ...(r.outOfDate ? { outOfDate: true } : {}) });
export function earlierTries(prev, dir, ticket) {
  let kept = []; try { kept = fs.readdirSync(dir); } catch {}
  const here = kept.map((n) => { try { return tryOf(JSON.parse(read(path.join(dir, n, "result.json")))); } catch { return null; } }).filter(Boolean), all = new Map();
  for (const x of [...here, ...(prev?.earlier ?? []), ...(prev?.ticket ? [tryOf(prev)] : [])]) if (x.ticket !== ticket) all.set(x.ticket, x);
  return [...all.values()].sort((a, b) => a.started.localeCompare(b.started));
}
export function report(run) {
  const c = Object.values(run.checks ?? {}), cell = (t) => String(t ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 400);
  return [`# Studio Pro ${run.version}: a ticket with no person`, "", `**${run.unclean ? "Not a clean pass" : run.result === "pass" ? "Pass" : "Fail"}.** ${run.unclean ? cell(run.unclean) : run.result === "pass" ? "From the plan to a pushed ticket branch." : `What stopped it: ${cell(run.stopped)}`}`, "",
    `Run ${run.started} on ${run.app}, ticket ${run.ticket}, suite commit ${run.commit}${run.outOfDate ? ", with the files Studio Pro generates left out of date (--out-of-date)" : ""}. ${run.minutes ?? "?"} minutes (limit ${run.limit}). The suite's table ${run.table === true ? "says hands-off is proven here" : run.table === false ? "says hands-off isn't proven here" : "doesn't say yet whether hands-off works here"}; this run doesn't change it.`,
    "", `${run.approved ? `Approve was pressed by this command at ${run.approved}, on the suite's own review page, not by a person: the approval in the plan says so.` : "No plan was approved in this run, by this command or by a person."}${c.length ? " What was found is read from the app's remote, a fresh copy of the branch, the files the suite's scripts wrote and the sessions' logs of what they ran, not from what a session said about it. That catches a session that is wrong, not one set on faking a run." : " Nothing was checked: the run didn't get that far."}`, "",
    ...(run.regenerated ? [`Before the ticket, the app was started once: Studio Pro rewrote ${run.regenerated.count} of its files${run.regenerated.count ? ` (${fewOf(run.regenerated.first, run.regenerated.count)}), ${run.regenerated.left ? "put back as they were, so that it does so again during the ticket" : `committed apart as ${run.regenerated.commit}, before the commit the ticket starts from`}` : ""}.`, ""] : []),
    ...(c.length ? ["| Check | Result | What was found |", "|---|---|---|", ...c.map((x) => `| ${x.what} | ${x.result === "pass" ? "pass" : `**${x.result}**`} | ${cell(x.said)} |`), ""] : []),
    ...(run.sessions?.length ? ["| Session | Model | Turns | Minutes | Cost (list price) |", "|---|---|---|---|---|", ...run.sessions.map((x) => `| ${x.log} | ${x.model ?? "?"} | ${x.turns ?? "not finished"} | ${x.seconds ? Math.round(x.seconds / 6) / 10 : "?"} | ${x.costUsd == null ? "?" : `$${x.costUsd.toFixed(2)}`} |`), `| All | | | | ${costOf(run.sessions)} |`, ""] : []),
    ...(run.warnings ?? []).flatMap((w) => [`**Warning:** ${w}`, ""]), `Test app put back: ${run.restored ?? "**not yet** (prove-hands-off.mjs <version> --restore)"}`, "",
    ...(run.earlier?.length ? ["## Earlier tries of this version", "", "A run marked * has its own log and files kept under its ticket's name, on the machine it ran on.", "", "| Started | Ticket | Commit | Result | Reason | Minutes | Cost |", "|---|---|---|---|---|---|---|", ...run.earlier.map((x) => `| ${x.started} | ${x.ticket}${x.kept ? " *" : ""}${x.outOfDate ? " (--out-of-date)" : ""} | ${x.commit} | ${x.result} | ${cell(x.reason)} | ${x.minutes ?? "?"} | ${x.cost ?? "none"} |`), ""] : [])].join("\n");
}
export const save = (run, file) => { fs.writeFileSync(`${file}.json`, JSON.stringify(run, null, 1) + "\n"); fs.writeFileSync(`${file}.md`, report(run)); };
