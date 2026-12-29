import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const { Session } = await import(pathToFileURL("C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a3d62cac43ed38b69/planning/tools/prove-version/session.mjs"));
const s = new Session(process.argv[2]), f = path.join(s.ws, "baseline.json"); if (!fs.existsSync(f)) { console.log("nothing to put back"); process.exit(0); }
if (s.isOpen()) console.log(s.ps(path.join(import.meta.dirname, "close-failed-build.ps1"), ["-Mpr", s.mpr]).out);
s.close(); console.log(await s.restore(JSON.parse(fs.readFileSync(f, "utf8")))); s.portBack(); fs.rmSync(f);
