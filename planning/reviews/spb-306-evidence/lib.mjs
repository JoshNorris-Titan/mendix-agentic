// SPB-308's probes: opens one version's test app through prove-version's Session, runs a probe, puts the app back.
//   node lib.mjs <version> <probe.mjs> [args]     (always through the screen queue)
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const W = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-312-combine-boxes/planning/tools/prove-version/", S = import.meta.dirname;
const { Session } = await import(pathToFileURL(W + "session.mjs")), { Writer } = await import(pathToFileURL(W + "writer.mjs")), { takeTurn, baselineFile, putBackLeft } = await import(pathToFileURL(W + "turn.mjs"));
const [V, probe, ...args] = process.argv.slice(2), s = new Session(V), w = new Writer(s), log = path.join(S, `${path.basename(probe, ".mjs")}-${V}${args.length ? "-" + args.join("-").replaceAll(":","") : ""}.txt`);
fs.writeFileSync(log, "");
const say = (m) => { const l = `${new Date().toISOString().slice(11, 19)} ${m}`; console.log(l.slice(0, 1500)); fs.appendFileSync(log, l + "\n"); };
takeTurn(s, (m) => { console.error(m); process.exit(2); });
await putBackLeft(s);
const base = s.baseline(); fs.writeFileSync(baselineFile(s), JSON.stringify(base));
const step = async (n, f) => { try { const r = await f(); say(`-- ${n}: ok ${r === undefined ? "" : typeof r === "string" ? r : JSON.stringify(r)}`); return r ?? true; } catch (e) { say(`-- ${n}: FAIL ${e.message}`); return null; } };
const reopen = async () => { say(`closed: ${s.close()}`); say(`opened in ${await s.open()} s`); };
let bad = 0;
try { say(`Studio Pro ${V}: opened in ${await s.open()} s; tools: ${s.names.join(", ")}`); await (await import(pathToFileURL(path.resolve(S, probe)))).default({ s, w, say, step, args, reopen, S, V }); }
catch (e) { bad = 1; say(`THE PROBE STOPPED: ${e.stack}`); }
try { say(`closed: ${s.close()}`); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s)); } catch (e) { bad = 1; say(`NOT PUT BACK: ${e.message}`); }
process.exit(bad);
