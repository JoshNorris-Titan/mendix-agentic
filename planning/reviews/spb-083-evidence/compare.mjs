// Runs each tool call in <cases.json> through the old and the new require-approval hook, in a throwaway workspace
// whose plan T-1 has an Approvals section (as a hands-off run's plan does once Josh approves), in a hand session and
// in a hands-off run (MENDIX_AUTONOMOUS_RUN). Prints one line per call: old/new exit code (0 passes, 2 blocks).
// usage: node compare.mjs <old hook> <new hook> <cases.json>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
const [oldHook, newHook, casesFile] = process.argv.slice(2);
const cases = JSON.parse(fs.readFileSync(casesFile, "utf8"));
const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-approval-ev-"));
fs.mkdirSync(path.join(ws, "main"));
fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
fs.mkdirSync(path.join(ws, ".claude", "state", "autonomous"), { recursive: true });
fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Ev", mcpPort: 7799, studioProVersion: "11.12.6", autonomous: { app: "ev", reviewPort: 8898 } }));
fs.writeFileSync(path.join(ws, ".claude", "state", "autonomous", "current-ticket"), "T-1");
fs.mkdirSync(path.join(ws, "work", "plans"), { recursive: true });
const line = "- **plan** approved 2026-12-09T10:00:00.000Z on the review page · sha256 `0123456789abcdef` · browser: Mozilla";
fs.writeFileSync(path.join(ws, "work", "plans", "T-1.md"), `# T-1 — a title\n\nBuild page A.\n\n## Approvals\n\n${line}\n`);
const sub = (v) => JSON.parse(JSON.stringify(v).replaceAll("@LINE@", JSON.stringify(line).slice(1, -1)).replaceAll("@PLAN@", path.join(ws, "work", "plans", "T-1.md").replaceAll("\\", "/")));
const go = (hook, call, run) => {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ws };
  if (run) env.MENDIX_AUTONOMOUS_RUN = "1"; else delete env.MENDIX_AUTONOMOUS_RUN;
  return spawnSync("node", [hook], { input: JSON.stringify(call), cwd: ws, encoding: "utf8", env }).status;
};
console.log("hand old/new | run old/new | expect | call");
let wrong = 0;
for (const { expect, call: raw } of cases) {
  const call = sub(raw);
  const r = [go(oldHook, call, false), go(newHook, call, false), go(oldHook, call, true), go(newHook, call, true)];
  const want = expect === "pass" ? 0 : 2;
  if (r[1] !== want || r[3] !== want) wrong++;
  console.log(`${r[0]}/${r[1]}          | ${r[2]}/${r[3]}         | ${expect.padEnd(6)} | ${call.tool_name}: ${JSON.stringify(call.tool_input).slice(0, 160)}`);
}
console.log(wrong ? `${wrong} call(s) not as expected with the new hook` : "every call as expected with the new hook");
fs.rmSync(ws, { recursive: true, force: true });
process.exit(wrong ? 1 : 0);
