// SPB-256: tests what the suite can do on one Studio Pro version, on that version's own test app, and writes down what
// works, what doesn't and what can't be done. It suggests the version's row for lib/studio-pro-versions.mjs; it never
// changes that table, and nothing it finds reaches a project until someone puts the row in and releases it.
//   node planning/tools/prove-version.mjs <version> [--parts reads,writes] [--no-screen | --screen-only] [--out <dir>]
//   node planning/tools/prove-version.mjs <version> --resume      goes on with a run that stopped: only what isn't settled
//   node planning/tools/prove-version.mjs <version> --restore     puts the test app back after a run that was killed
//   node planning/tools/prove-version.mjs --list                  the parts and their checks
//   ... --break <tool or script file name>   that one says it worked and does nothing: the run must then report fails
//                                             (writes <version>-broken-<name>, never the version's own result)
// Parts marked [screen] use the mouse and keyboard; they come last, together.
// Writes <out>/<version>.json and .md (default planning/reviews/version-runs), after every part. A run of some parts keeps
// the others' results when they are from this same suite commit; when they aren't, it writes <version>-partial instead.
// The test app is opened, closed at the end, and put back as it was: files, branches, its own bare remote and the app's
// database. Studio Pro's built files (deployment/) are rewritten by any open, and aren't compared.
// A real project is refused (prove-version/session.mjs refusal).
// Exit, for the parts asked for: 0 every check passed or isn't possible there, and nothing differs from the table; 1 a fail,
// a check not run, or a difference; 2 refused, or usage.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { count, explain, noticed, reset, runPart, save, settled, suggestRow } from "./prove-version/core.mjs";
import { Session } from "./prove-version/session.mjs";
import { Writer } from "./prove-version/writer.mjs";
import { PARTS } from "./prove-version/parts.mjs";

const argv = process.argv.slice(2);
const has = (n) => argv.includes(n) && !!argv.splice(argv.indexOf(n), 1);
const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1] ?? ""; };
const stop = (m) => { console.error(m); process.exit(2); };
if (has("--list")) { for (const p of PARTS) console.log(`${p.id}${p.screen ? " [screen]" : ""}: ${p.title}\n${Object.entries(p.checks).map(([k, v]) => `    ${k}: ${v}`).join("\n")}`); process.exit(0); }
const only = opt("--parts")?.split(","), outDir = path.resolve(opt("--out") ?? path.join(import.meta.dirname, "../reviews/version-runs")), broke = opt("--break");
const resume = has("--resume"), restoreOnly = has("--restore"), noScreen = has("--no-screen"), screenOnly = has("--screen-only"), [version] = argv;
if (!version || argv.length > 1 || broke === "") stop("usage: node planning/tools/prove-version.mjs <version> [--parts a,b] [--no-screen | --screen-only] [--resume | --restore] [--break <name>] [--out <dir>]   (or --list)");
const bad = only?.filter((id) => !PARTS.some((p) => p.id === id)); if (bad?.length) stop(`no part ${bad.join(", ")}; there are ${PARTS.map((p) => p.id).join(", ")}`);
const chosen = PARTS.filter((p) => (!only || only.includes(p.id)) && !(noScreen && p.screen) && !(screenOnly && !p.screen));
if (!chosen.length && !restoreOnly) stop("those options leave no part to run");
let s; try { s = new Session(version, { broken: broke }); } catch (e) { stop(e.message); }
fs.mkdirSync(outDir, { recursive: true });
const commit = execFileSync("git", ["-C", import.meta.dirname, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(), some = !!only || noScreen || screenOnly;
const read = (f) => { try { return JSON.parse(fs.readFileSync(`${f}.json`, "utf8")); } catch { return null; } };
let file = path.join(outDir, broke ? `${version}-broken-${broke.replace(/[^\w.-]/g, "_")}` : version);
if (some && !broke && read(file) && read(file).commit !== commit) file += "-partial";   // never over a full result of another commit
const stateFile = path.join(s.ws, "baseline.json");
const stored = () => { try { return JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch { return null; } };

// one run a version: taken before anything is looked at, and only a file of a process that is gone is taken over
const mine = path.join(s.ws, "running"), alive = (pid) => { try { return /"node\.exe"/i.test(execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true })); } catch { return true; } };
for (;;) {
  try { fs.writeFileSync(mine, String(process.pid), { flag: "wx" }); break; } catch (e) { if (e.code !== "EEXIST") throw e; }
  const pid = fs.readFileSync(mine, "utf8"); if (!pid || alive(pid)) stop(`REFUSED: another run on ${version} is still going (process ${pid || "just starting"}; ${mine})`); fs.rmSync(mine, { force: true });
}
process.on("exit", () => fs.rmSync(mine, { force: true }));

// The baseline is kept from before the first open until the app is back: a run that is killed leaves it, and the next one
// starts by putting the app back, so a half-done part is never taken for the app's own content.
const left = stored();
// what an earlier run left in the run's own folder
for (const n of fs.readdirSync(s.ws)) if (/^(mf-|stop-|other-|access-|suite$)/.test(n)) fs.rmSync(path.join(s.ws, n), { recursive: true, force: true });
if (left) { try { s.close(); console.log(`put back after an earlier run: ${s.restore(left)}`); s.portBack(); fs.rmSync(stateFile); } catch (e) { stop(e.message); } }
if (restoreOnly) { console.log(left ? "done" : "nothing to put back"); process.exit(0); }
let base; try { base = s.baseline(); } catch (e) { stop(e.message); }

let run = { version, app: s.app, commit, started: new Date().toISOString(), broke: broke ?? undefined, parts: {} };
if (some && !resume && !broke && read(file)?.commit === commit) run = { ...read(file), again: new Date().toISOString() };
if (resume) { try { run = { ...JSON.parse(fs.readFileSync(`${file}.json`, "utf8")), resumed: new Date().toISOString() }; } catch { stop(`no run of ${version} to go on with in ${outDir}`); } if (run.commit !== commit) stop(`that run was on suite commit ${run.commit} and this is ${commit}, so its results don't count here; start again without --resume`); }
const plan = chosen.filter((p) => !(resume && settled(run.parts[p.id])));
// every part is in the result from the start, as "not run": one left out can't be mistaken for one that passed
// (and one about to be run again doesn't keep its old answers)
for (const p of PARTS) if (!run.parts[p.id] || plan.includes(p)) run.parts[p.id] = reset(p);
delete run.finished; delete run.restored; delete run.stopped; save(run, file);

const ctx = { s, w: new Writer(s), log: console.log, gone: () => !s.isOpen() };
fs.writeFileSync(stateFile, JSON.stringify(base));
let failed = null;
try {
  for (const p of plan) {
    const t0 = Date.now();
    // each part starts from the app as it was found: what an earlier one left can't make this one pass or fail
    s.close(); s.restore(base);
    const took = await s.open();
    console.log(`${version} ${p.id}: opened in ${took} s`);
    run.parts[p.id] = await runPart(p, ctx); run.parts[p.id].seconds = Math.round((Date.now() - t0) / 1000);
    save(run, file);
  }
} catch (e) { failed = e; console.error(`the run stopped: ${e.message}`); }
try { s.close(); run.restored = s.restore(base); s.portBack(); fs.rmSync(stateFile); } catch (e) { failed ??= e; run.restored = `NOT PUT BACK: ${e.message}`; console.error(run.restored); }
if (failed) run.stopped = failed.message; else if (Object.values(run.parts).every((p) => p.finished && !p.error)) run.finished = new Date().toISOString();
if (s.warnings.length) run.warnings = [...(run.warnings ?? []), ...s.warnings];
// what was asked for decides the totals and the exit code, parts a resumed run had already settled included; a run broken on
// purpose has to have used the thing, and to have failed over it
const asked = { ...run, parts: Object.fromEntries(chosen.map((p) => [p.id, run.parts[p.id]])) }, n = count(asked), d = suggestRow(asked);
const seen = noticed(asked); if (broke) { run.noticed = seen.failed.length > 0; if (!run.noticed) failed ??= new Error("not noticed"); }
save(run, file);
console.log(`\n${version}: ${n.pass} pass, ${n.fail} fail, ${n["not possible"]} not possible, ${n["not run"]} not run\n${d.differs.map((x) => `DIFFERS ${x.fact}: table ${JSON.stringify(x.table)}, run ${JSON.stringify(x.run)}`).join("\n")}\n${file}.md`);
if (broke) console.log(s.faked || seen.failed.length || seen.passed.length ? `${run.noticed ? "the break was noticed" : "THE BREAK WASN'T NOTICED"}: ${broke} was used ${s.faked} time(s) in this run; failed over it: ${seen.failed.join(", ") || "nothing"}${seen.passed.length ? `; used it and passed: ${seen.passed.join(", ")}` : ""}` : `NOTHING WAS BROKEN: these parts never used anything called ${broke}`);
else for (const x of explain(asked)) console.log(`${x.what}: ${x.why ?? "NOT EXPLAINED"}`);
process.exit(failed || n.fail || n["not run"] || d.differs.length || (resume ? run.warnings ?? [] : s.warnings).length ? 1 : 0);
