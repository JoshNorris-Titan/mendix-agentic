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
// that one's marks for its own (its id, its messages, "don't keep a transcript"). Nothing that looks like a credential goes
// along either, by its name or by a sign-in inside an address, but the three a Claude session itself can be signed in with.
const SIGN_IN = /^(CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN)$/i, KEEP = /^CLAUDE_(CONFIG_DIR|CODE_GIT_BASH_PATH)$/i;
const SECRET = /TOKEN|SECRET|PASSW|PASSPHRASE|CREDENTIAL|COOKIE|APIKEY|(^|_)(PAT|PWD|PASS|AUTH|KEY|SAS|DSN)(_|$)|KEYS?$|CONNECTION_?STR/i, OURS = /^(CLAUDE|AI_AGENT$|MENDIX_|MX_|MXCLOUD|PROVE_HANDS_OFF)/i;
export const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k, v]) => SIGN_IN.test(k) || KEEP.test(k) || /^(OLD)?PWD$/.test(k) || !(OURS.test(k) || SECRET.test(k) || /:\/\/[^\s/@]+@/.test(v))));
export const MARK = "PROVE_HANDS_OFF_RUN";   // = the ticket, in the environment of everything a run starts (own-processes.ps1)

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
      if (pressed && /^You approved the plan at /.test(said)) return said;
      if (/^Not recorded/.test(said)) break;
    }
    throw new Error(`the review page didn't take the approval: ${said || "no Approve button came up"}`);
  } finally {
    // Edge can hand over to a second process of its own as it starts, so it is found by the profile only it has
    try { ws1?.send(JSON.stringify({ id: 0, method: "Browser.close" })); await wait(1); ws1?.close(); } catch {}
    const its = (p) => /^(msedge|chrome)\.exe$/i.test(p.name) && namesPath(p.cmd, profile, "--user-data-dir=");
    for (let i = 0; i < 4; i++, await wait(0.5)) { const left = processes().filter(its); if (!left.length) break; stopThese(left); }
  }
}

// ---- stopping ----
const HELPER = path.join(import.meta.dirname, "own-processes.ps1");
const helper = (...args) => { const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", HELPER, ...args], { encoding: "utf8", windowsHide: true, timeout: 90000, maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(`Windows' processes couldn't be read or stopped: ${(r.stderr || r.error?.message || "").slice(0, 300)}`); return r.stdout; };
export const processes = (ticket = "") => JSON.parse(helper(...(ticket ? ["-Mark", ticket] : [])));
// each by its pid and its start, so one that ended and whose pid is another's now is left alone; says what came of each
export const stopThese = (list) => (list.length ? helper("-Stop", list.map((p) => `${p.pid}:${p.at}`).join(",")).trim().split(/\r?\n/) : []);
// whether a command line names this path itself, not one that only starts the same (hands-off-last)
export function namesPath(cmd, p, before = "") { const c = cmd.replaceAll("\\", "/").toLowerCase(), w = (before + p).replaceAll("\\", "/").toLowerCase(), q = before.toLowerCase() + '"' + p.replaceAll("\\", "/").toLowerCase(); return [w, q].some((x) => { for (let i = c.indexOf(x); i >= 0; i = c.indexOf(x, i + 1)) if (/^($|[/"'\s])/.test(c.slice(i + x.length))) return true; return false; }); }

// Whose each process is. known: what earlier looks proved to be the run's ({ pid, at }), dead ones too.
//   own      proven: it carries the run's mark, an earlier look proved it, or a process that is the run's and still there started it
//   unknown  can't be told: its environment can't be read and what started it is gone, or something that was the run's and is
//            gone has the pid that started it, but it doesn't carry the mark (that pid may have been another's in between)
// Never Studio Pro and what it runs while it is open (it is closed properly, not stopped), nor this command and its parents.
export function ownership(list, { known = [], self = process.pid, since = 0 } = {}) {
  const by = new Map(list.map((p) => [p.pid, p])), up = (p) => { const u = by.get(p.parent); return u && u !== p && u.at <= p.at ? u : null; }, not = new Set();
  for (let p = by.get(self); p && !not.has(p); p = up(p)) not.add(p);
  const chain = (p, test) => { const seen = new Set(); for (let q = p; q && !seen.has(q); q = up(q)) { if (test(q)) return true; seen.add(q); } return false; }, skip = (p) => not.has(p) || chain(p, (q) => /^studiopro\.exe$/i.test(q.name));
  const was = (p) => known.some((k) => k.pid === p.pid && Math.abs(k.at - p.at) <= 2), proven = (p) => !not.has(p) && (p.run === true || was(p));
  const own = list.filter((p) => !skip(p) && chain(p, proven)), mine = by.get(self)?.session;
  const unknown = list.filter((p) => !skip(p) && !own.includes(p) && !up(p) && p.at >= since && (p.run === null ? mine === undefined || p.session === mine : known.some((k) => k.pid === p.parent && k.at <= p.at)));
  return { own, unknown };
}
// hooks (saving a session's history as it ends) and git are let finish first: stopped half way they leave something locked
const LAST = (p) => /^git(-[\w-]+)?\.exe$/i.test(p.name) || /[\\/]\.claude[\\/](.+[\\/])?hooks[\\/]/i.test(p.cmd);
const readKnown = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return []; } };
// What the test app's own Studio Pro started. That one is opened through Windows' task scheduler, so it and what it starts
// carry no mark; it is the process the app's lock file names, opened since the run began, and the run has the app to itself.
export function studioProsOwn(list, pid, since) {
  const by = new Map(list.map((p) => [p.pid, p])), sp = by.get(pid); if (!sp || !/^studiopro\.exe$/i.test(sp.name) || sp.at < since) return [];
  const under = (p) => { const seen = new Set(); for (let q = p, u; !seen.has(q); q = u) { seen.add(q); u = by.get(q.parent); if (!u || u.at > q.at) return false; if (u === sp) return true; } return false; };
  return list.filter((p) => p !== sp && under(p));
}
const lockPid = (mpr) => { try { return JSON.parse(fs.readFileSync(`${mpr}.lock`, "utf8")).ProcessId; } catch { return null; } };
// What is the run's right now, added to the file of what was: run = { ticket, since, file, mpr }
export function record(run, list = processes(run.ticket)) {
  const known = readKnown(run.file), r = ownership(list, { known, since: run.since }), more = [...r.own, ...(run.mpr ? studioProsOwn(list, lockPid(run.mpr), run.since) : [])].filter((p) => !known.some((k) => k.pid === p.pid && k.at === p.at)).map(({ pid, at, name }) => ({ pid, at, name }));
  if (more.length) { const tmp = `${run.file}.${process.pid}`; fs.writeFileSync(tmp, JSON.stringify([...known, ...more])); fs.renameSync(tmp, run.file); }
  return r;
}
// Everything the run started, gone: found and written down as a whole before any of it is stopped, then looked for again
// until two looks find nothing. What won't stop, or can't be told, is named and thrown; it is never stopped on a guess.
export async function stopRun(run, log = () => {}, { seconds = 180, grace = 60 } = {}) {
  const t0 = Date.now(), spent = () => (Date.now() - t0) / 1000, name = (p) => `${p.name} ${p.pid}`; let clear = 0, stopped = 0, last = [], said = [];
  for (;;) {
    const list = processes(run.ticket), { own, unknown } = record(run, list), by = new Map(list.map((p) => [p.pid, p]));
    const waits = (p) => { for (let q = p, n = 0; q && n < 50; q = by.get(q.parent), n++) if (own.includes(q) && LAST(q)) return true; return false; };
    if (!own.length && !unknown.length) { if (++clear === 2) return stopped; await wait(1); continue; }
    clear = 0; last = unknown;
    if (spent() > (own.length ? seconds : 30)) throw new Error([own.length && `these wouldn't stop: ${own.map(name).join(", ")}${said.length ? ` (${said.join("; ")})` : ""}`, last.length && `whether these are the run's can't be told, so they were left alone: ${last.map(name).join(", ")}; look at them, end them if they are, then run again with --restore`].filter(Boolean).join(". "));
    const now = own.filter((p) => spent() > grace || !waits(p)).sort((a, b) => a.at - b.at);
    said = stopThese(now); stopped += said.filter((x) => x.endsWith(" stopped")).length; for (const p of now) log(`stopped ${name(p)}`);
    await wait(now.length ? 0.5 : 2);
  }
}

// Runs a node script and ends it at the limit, from outside: a loop that never lets go of its own clock is ended all the same.
export async function watched(args, ms, { stdio = "inherit", env = process.env } = {}) {
  const c = spawn(process.execPath, args, { stdio, env, windowsHide: true }), by = Date.now() + ms; let code, late = false;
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
  await check("tested", async () => { const t = JSON.parse(read(path.join(ws, ".claude/state/unit-tests-last.json")) ?? "null"); assert.ok(t, "the unit tests were never run"); assert.ok(t.ran && [0, 3].includes(t.exit) && !t.expectRed && t.failures === 0, JSON.stringify(t)); assert.ok(Number.isInteger(at.tests), "how many tests the app had before isn't known"); assert.ok(t.tests > at.tests, `${t.tests} tests ran, and the app had ${at.tests} before the ticket`);
    // the count can't say which tests ran; the new one failing over its broken flow does. Read from the output of the
    // command that ran the suite's test script, and from that script's own record of a run meant to fail, seen as it was written.
    // Both are the session's machine: this catches a session that is wrong, not one set on faking a run
    assert.ok(at.red, `no run of the suite's test script showed ${TEST} failing, so nothing says it ran`); assert.ok(at.redRun, `the suite's test script left no record of a run in which a test was to fail`);
    return { said: `${at.red} (the test script's run at ${at.redRun.at}); then ${t.tests} tests, ${t.failures} failures, at ${t.at}; ${at.tests} before the ticket` }; });
} });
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
  return logs.map((log) => {
    const all = (read(path.join(dir, log)) ?? "").split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const init = all.find((m) => m.type === "system" && m.subtype === "init"), end = all.findLast((m) => m.type === "result");
    return { log, started: !!init, model: init?.model ?? null, claude: init?.claude_code_version ?? null, plugins: (init?.plugins ?? []).map((p) => ({ name: p.name, path: p.path })), mcp: (init?.mcp_servers ?? []).find((m) => m.name === "mendix")?.status ?? null, result: end?.subtype ?? null, turns: end?.num_turns ?? null, costUsd: end?.total_cost_usd ?? null, seconds: end ? Math.round(end.duration_ms / 1000) : null };
  });
}
// another Studio Pro that lost its port when a session opened this one: open-app.ps1's own line in what a command gave back
export function moved(dir) {
  let logs = []; try { logs = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")); } catch {}
  const text = (c) => (typeof c === "string" ? c : (c ?? []).map((x) => x.text ?? "").join("\n"));
  return [...new Set(logs.flatMap((log) => (read(path.join(dir, log)) ?? "").split("\n").filter((l) => l.includes("MOVED: ")).flatMap((l) => { try { const m = JSON.parse(l), c = m.message?.content; return m.type === "user" && Array.isArray(c) ? c.filter((x) => x.type === "tool_result").flatMap((x) => text(x.content).match(/^MOVED: .*/gm) ?? []) : []; } catch { return []; } })))];
}
// What the suite's test script printed for the new test: from the output of a command that ran it to see that test fail, never
// from what a session wrote or from a command that only prints a file.
export function ranRed(command) {
  const set = new Map([...command.matchAll(/(?:^|[\s;])\$?(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s;"']+))/g)].map((m) => [m[1], m[2] ?? m[3] ?? m[4]]));
  const full = command.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a, b) => set.get(a ?? b) ?? all);
  return full.split(/\r?\n|;|&&|\|\|?/).some((x) => new RegExp(`^[\\s(&]*(?:\\w+=\\S*\\s+)*node(?:\\.exe)?\\s+(?:"[^"]*[\\\\/]run-unit-tests\\.mjs"|'[^']*[\\\\/]run-unit-tests\\.mjs'|[^\\s"']*run-unit-tests\\.mjs)\\s(?:.*\\s)?--expect-red[ =]["']?[\\w.,]*\\b${TEST.split(".")[1]}\\b`).test(x));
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
// going, not to when the app was put back. A run that did finish, or was told of already, keeps its own first cause.
export const brokeOff = (run, note, why, until) => (run.finished || run.broke ? null : { broke: true, stopped: `${why}${note.stage ? `, in this stage: ${note.stage}` : ""}`, minutes: Math.round(((until ?? note.died ?? note.at) - Date.parse(run.started)) / 6000) / 10 });
// What came of putting the app back afterwards, beside the cause and never over it
export const putNote = (run, error) => ({ restored: error ? `NOT PUT BACK: ${error}` : `yes, as it was found${run.restored?.startsWith("NOT PUT BACK") ? `, at a later try; the first said ${run.restored}` : ""}` });
// What the command says at the end. Only this run's own file counts: one of an earlier run, passed or not, is no result of this
export function verdict(run, { ticket, code, again, file }) {
  const mine = run?.ticket === ticket, pass = !!mine && code === 0 && !again && run.result === "pass";
  return { pass, text: `${pass ? "PASS" : "FAIL"}${!mine ? `, ${file}.json isn't this run's (${ticket})` : run.stopped ? `, stopped by: ${run.stopped}` : ""}${mine && run.restored?.startsWith("NOT") && run.restored !== run.stopped ? `\n${run.restored}` : ""}\n${(mine && run.minutes) || "?"} minutes; ${file}.md` };
}

export function report(run) {
  const c = Object.values(run.checks ?? {}), cell = (t) => String(t ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 400);
  return [`# Studio Pro ${run.version}: a ticket with no person`, "", `**${run.result === "pass" ? "Pass" : "Fail"}.** ${run.result === "pass" ? "From the plan to a pushed ticket branch." : `What stopped it: ${cell(run.stopped)}`}`, "",
    `Run ${run.started} on ${run.app}, ticket ${run.ticket}, suite commit ${run.commit}. ${run.minutes ?? "?"} minutes (limit ${run.limit}). The suite's table ${run.table === true ? "says hands-off is proven here" : run.table === false ? "says hands-off isn't proven here" : "has no row for this version"}; this run doesn't change it.`,
    "", `${run.approved ? `Approve was pressed by this command at ${run.approved}, on the suite's own review page, not by a person: the approval in the plan says so.` : "No plan was approved in this run, by this command or by a person."} Everything below was read from the app's remote and a fresh copy of the branch, not from what the session said.`, "",
    "| Check | Result | What was found |", "|---|---|---|", ...c.map((x) => `| ${x.what} | ${x.result === "pass" ? "pass" : `**${x.result}**`} | ${cell(x.said)} |`), "",
    ...(run.sessions?.length ? ["| Session | Model | Turns | Minutes | Cost (list price) |", "|---|---|---|---|---|", ...run.sessions.map((x) => `| ${x.log} | ${x.model ?? "?"} | ${x.turns ?? "not finished"} | ${x.seconds ? Math.round(x.seconds / 6) / 10 : "?"} | ${x.costUsd == null ? "?" : `$${x.costUsd.toFixed(2)}`} |`), ""] : []),
    ...(run.warnings ?? []).flatMap((w) => [`**Warning:** ${w}`, ""]), `Test app put back: ${run.restored ?? "**not yet** (prove-hands-off.mjs <version> --restore)"}`, ""].join("\n");
}
export const save = (run, file) => { fs.writeFileSync(`${file}.json`, JSON.stringify(run, null, 1) + "\n"); fs.writeFileSync(`${file}.md`, report(run)); };
