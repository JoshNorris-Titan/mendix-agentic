import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const { Session } = await import(pathToFileURL("C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a3d62cac43ed38b69/planning/tools/prove-version/session.mjs"));
const s = new Session(process.argv[2]), f = path.join(s.ws, "baseline.json"); if (!fs.existsSync(f)) { console.log("nothing to put back"); process.exit(0); }
if (s.isOpen()) console.log(s.ps(path.join(import.meta.dirname, "close-failed-build.ps1"), ["-Mpr", s.mpr]).out);
s.close(); console.log(await s.restore(JSON.parse(fs.readFileSync(f, "utf8")))); s.portBack(); fs.rmSync(f);
const A = path.join(s.ws, ".claude/state/autonomous"), P = path.join(s.ws, "work/plans"), ct = path.join(A, "current-ticket");
if (fs.existsSync(ct) && fs.readFileSync(ct, "utf8").startsWith("SPB299")) fs.rmSync(ct);
for (const d of [path.join(A, "tickets"), P]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.startsWith("SPB299")) fs.rmSync(path.join(d, f), { recursive: true });
for (const d of [path.join(A, "tickets"), A, P, path.dirname(P)]) try { fs.rmdirSync(d); } catch {}
