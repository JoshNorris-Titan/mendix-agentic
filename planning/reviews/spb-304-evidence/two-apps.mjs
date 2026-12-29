// SPB-304: a test app on its own port, then others opened by hand on that same port, one at a time. For each: who serves which
// port, whose model a read returns, and what the suite's hook says to a session of the second app and to one of the first.
//   node two-apps.mjs <first version> <version> [<version> ...]     (through the screen queue only)
import { execFileSync, spawnSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const R = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-304-wrong-app/", T = R + "planning/tools/", P = R + "plugins/mendix-agentic/", S = import.meta.dirname;
const load = (f) => import(pathToFileURL(f)), { Session } = await load(T + "prove-version/session.mjs"), { takeTurn, baselineFile } = await load(T + "prove-version/turn.mjs");
const { mcpPorts } = await load(P + "skills/studio-pro-authoring/scripts/lib/app-identity.mjs"), { connect, resultText } = await load(P + "lib/mcp-rpc.mjs");
const [first, ...others] = process.argv.slice(2), log = path.join(S, `two-apps-${first}-${others.join("-")}.txt`); fs.writeFileSync(log, "");
const say = (m) => { const l = `${new Date().toISOString().slice(11, 19)} ${m}`; console.log(l.slice(0, 1800)); fs.appendFileSync(log, l + "\n"); };
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), refuse = (m) => { console.error(m); process.exit(2); };
const free = () => (Number(execFileSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory"], { encoding: "utf8" })) / 1048576).toFixed(1);
const setPort = (v, p) => { const r = spawnSync(process.execPath, ["--no-warnings", T + "set-mcp-port.mjs", v, String(p)], { encoding: "utf8" }); if (r.status) throw new Error(r.stdout); };
const table = () => execFileSync("netsh", ["http", "show", "servicestate", "view=requestq", "verbose=no"], { encoding: "utf8" }).split(/^Request queue name:/m).slice(1).map((b) => [b.match(/ID:\s*(\d+), image: .*?\\Mendix\\([\d.]+)/)?.slice(1).join(" ") ?? "?", [...b.matchAll(/HTTPS?:\/\/\S+MCP\S*/gi)].map((m) => m[0])]).filter(([, u]) => u.length).map(([p, u]) => `pid ${p}: ${u.join(" ")}`).join("; ");
// a session of the app on `mcpPort`, as a workspace of its own
const workspace = (s, mcpPort) => { const ws = path.join(s.ws, "suite-spb304"); fs.rmSync(ws, { recursive: true, force: true }); fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: s.app, checkout: s.dir, mpr: "Throwaway.mpr", mcpPort, studioProVersion: s.version }));
  fs.writeFileSync(path.join(ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { type: "http", url: `http://localhost:${mcpPort}/mcp` } } })); return ws; };
const read = (ws) => { const t0 = performance.now(), r = spawnSync(process.execPath, [P + "hooks/connection-app.mjs"], { cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws, CLAUDE_CONFIG_DIR: ws }, encoding: "utf8", input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: "spb304", tool_use_id: "r1", tool_name: "mcp__mendix__ped_read_document", tool_input: {}, cwd: ws }) });
  const ms = Math.round(performance.now() - t0), h = r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null; return `${ms} ms: ${h ? `${h.permissionDecision ?? "goes on, with a note"}: ${h.permissionDecisionReason ?? h.additionalContext}` : "goes on, nothing said"}${r.stderr}`; };
const answers = async (port) => { try { const c = await connect(port, { timeoutMs: 30000, client: "spb304" }); const mods = resultText(await c.rpc("tools/call", { name: "list_modules", arguments: {} })); return `Studio Pro ${c.init.serverInfo.version}, modules ${mods.replace(/\s+/g, " ").slice(0, 120)}`; } catch (e) { return `no answer (${e.message.slice(0, 120)})`; } };
// Only apps this run opens itself: one that is open, or that another run left half done, is somebody else's, and isn't closed or put back here
const mineToUse = (s) => { if (s.isOpen() || fs.existsSync(baselineFile(s))) throw new Error(`${s.app} is open or was left by another run: not touched`); };
let bad = 0; const A = new Session(first); try { mineToUse(A); for (const v of others) mineToUse(new Session(v)); } catch (e) { refuse(e.message); } takeTurn(A, refuse); const baseA = A.baseline(); fs.writeFileSync(baselineFile(A), JSON.stringify(baseA));
try {
  say(`memory free ${free()} GB; before: ${table()}`); say(`${first} opened in ${await A.open()} s on ${A.port}; ${table()}`);
  const bare = () => { const t0 = performance.now(); spawnSync(process.execPath, ["-e", "0"]); return Math.round(performance.now() - t0); }; say(`starting node alone takes ${[bare(), bare(), bare(), bare(), bare()].join(", ")} ms here now`);
  const wsA = workspace(A, A.port); say(`the first app's own session, first read: ${read(wsA)}`); for (let i = 0; i < 5; i++) say(`  next read: ${read(wsA)}`);
  for (const v of others) {
    say(`== ${v} opened by hand with port ${A.port} in its settings; ${free()} GB free`);
    const B = new Session(v); mineToUse(B); takeTurn(B, (m) => { throw new Error(m); }); const baseB = B.baseline(), was = B.portNow(); fs.writeFileSync(baselineFile(B), JSON.stringify(baseB));
    try {
      setPort(v, A.port); const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(S, "hand-start.ps1"), "-Version", v, "-Mpr", B.mpr], { encoding: "utf8" }); say(`${r.stdout.trim()} ${r.stderr.trim()}`.slice(0, 600)); if (r.status) throw new Error("it didn't open");
      const ws = workspace(B, A.port), pid = Number(JSON.parse(fs.readFileSync(`${B.mpr}.lock`, "utf8").replace(/^\uFEFF/, "")).ProcessId);
      say(`its session's first read, at once: ${read(ws)}`);
      for (let i = 0; i < 9 && !(mcpPorts() ?? {})[pid]; i++) await wait(10);
      say(`who serves what: ${table()}`); say(`its port setting now: ${B.portNow()}`); say(`port ${A.port} answers as: ${await answers(A.port)}`);
      for (const p of (mcpPorts() ?? {})[pid] ?? []) if (p !== A.port) say(`port ${p} answers as: ${await answers(p)}`);
      say(`its session's read: ${read(ws)}`); say(`again: ${read(ws)}`); fs.rmSync(path.join(wsA, ".claude", "state"), { recursive: true, force: true }); say(`the first app's session's read: ${read(wsA)}`);
    } catch (e) { bad = 1; say(`FAILED: ${e.message}`); }
    say(`closed: ${B.close()}`); say(await B.restore(baseB)); setPort(v, was); fs.rmSync(baselineFile(B)); fs.rmSync(path.join(B.ws, "suite-spb304"), { recursive: true, force: true }); say(`port setting back to ${B.portNow()}; after its close ${A.port} answers as: ${await answers(A.port)}`);
  }
} catch (e) { bad = 1; say(`STOPPED: ${e.stack}`); }
try { say(`closed: ${A.close()}`); say(await A.restore(baseA)); A.portBack(); fs.rmSync(baselineFile(A)); fs.rmSync(path.join(A.ws, "suite-spb304"), { recursive: true, force: true }); } catch (e) { bad = 1; say(`NOT PUT BACK: ${e.message}`); }
say(`after: ${table()}; ${free()} GB free`); process.exit(bad);
