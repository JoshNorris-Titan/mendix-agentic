// SPB-301 probe on a version's test app: node probe.mjs <version> <steps.mjs>. steps: export default async (t) => {}
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const R = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a49de58d19d55d5f7/planning/tools/prove-version", u = (f) => pathToFileURL(f).href;
const { Session, wait, AUTO, AUTHOR } = await import(u(`${R}/session.mjs`)), { Writer } = await import(u(`${R}/writer.mjs`)), { takeTurn, putBackLeft, baselineFile } = await import(u(`${R}/turn.mjs`));
const [v, steps] = process.argv.slice(2), s = new Session(v), t0 = Date.now(), lines = [], out = path.join(import.meta.dirname, `${path.basename(steps, ".mjs")}-${v}.txt`);
const say = (m) => { const l = `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${m}`; console.log(l); lines.push(l); fs.writeFileSync(out, lines.join("\n") + "\n"); };
const ui = (d) => { const r = s.ps(path.join(import.meta.dirname, "ui-step.ps1"), ["-Mpr", s.mpr, "-Do", d], 200); say(`ui ${d}${r.status ? ` (exit ${r.status})` : ""}\n${r.out}`); return r.out; };
takeTurn(s, (m) => { console.error(m); process.exit(1); }); if (s.isOpen()) ui("settle"); await putBackLeft(s);
const base = s.baseline(); fs.writeFileSync(baselineFile(s), JSON.stringify(base));
// which files under mprcontents hold this text (names and texts are stored plain in the unit files)
const has = (text) => { const b = Buffer.from(text), hit = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { try { if (fs.readFileSync(p).includes(b)) hit.push(`${path.relative(path.join(s.dir, "mprcontents"), p)} ${new Date(fs.statSync(p).mtimeMs).toISOString().slice(11, 23)}`); } catch {} } } }; walk(path.join(s.dir, "mprcontents")); return hit; };
const F = "MyFirstModule.SUB_Number_Double", G = "MyFirstModule.SUB_Order_Target";
const unit = async (name = F, type = "Microflows$Microflow") => s.model.get((await s.model.list(type)).find((x) => x.$QualifiedName === name).$ID);
// what git sees changed, as a developer's commit would hold it
const git = () => say(`git: ${s.git("status", "--porcelain", "-uall").split("\n").join(", ") || "clean"}`);
const flow = async (value, name = F) => { const x = await unit(name), end = x.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent"); await s.model.ops(x.$ID, [{ type: "setProperty", unitId: x.$ID, targetId: end.$ID, propertyName: "returnValue", value }]); };
const change = async (text, name = F, type) => { const x = await unit(name, type); await s.model.ops(x.$ID, [{ type: "setProperty", unitId: x.$ID, targetId: x.$ID, propertyName: "documentation", value: text }]); };
const disk = async (text, secs = 8, what = "") => { let h; for (let i = 0; i <= secs; i++) { h = has(text); if (h.length) break; if (i < secs) await wait(1); } say(`${what || text}: ${h.length ? `ON DISK (${h.join(", ")}; now ${new Date().toISOString().slice(11, 23)})` : `NOT on disk after ${secs} s`}`); return h.length > 0; };
const save = () => { const r = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state")]); say(`save-app.ps1 exit ${r.status}: ${r.out}`); return r; };
let bad = 0;
try { say(`${v} opened in ${await s.open()} s; tools: ${s.names.join(", ")}`); await (await import(u(path.resolve(steps)))).default({ s, w: new Writer(s), ui, say, change, flow, git, disk, save, has, unit, wait, F, G, AUTO, AUTHOR }); }
catch (e) { bad = 1; say(`STOPPED ${e.stack}`); }
finally { try { if (s.isOpen()) ui("settle"); say(s.close().split("\n").slice(-2).join(" | ")); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s)); } catch (e) { bad = 1; say(`NOT PUT BACK ${e.message}`); } }
process.exit(bad);
