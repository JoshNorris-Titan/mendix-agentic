// only puts back what an earlier probe left open: node putback-only.mjs <version>
import path from "node:path"; import { pathToFileURL } from "node:url";
const R = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a49de58d19d55d5f7/planning/tools/prove-version", u = (f) => pathToFileURL(f).href;
const { Session } = await import(u(`${R}/session.mjs`)), { takeTurn, putBackLeft } = await import(u(`${R}/turn.mjs`)); const s = new Session(process.argv[2]);
takeTurn(s, (m) => { console.error(m); process.exit(1); }); if (s.isOpen()) console.log(s.ps(path.join(import.meta.dirname, "ui-step.ps1"), ["-Mpr", s.mpr, "-Do", "settle"]).out); console.log(await putBackLeft(s) ? "put back" : "nothing to put back");
