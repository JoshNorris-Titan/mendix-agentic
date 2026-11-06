// SPB-151: what the suite's port hooks cost on a shell command that is not a port, the first version (d84f670:
// before-write, model-preflight and after-tool all ran on every shell call, each loading lib.mjs, and
// model-preflight all its checks, before looking at the command) against the current one (port-pre.mjs before
// the call and after-tool.mjs after it, each ending in shell-gate.mjs before anything else loads). Runs are
// interleaved so machine noise lands on both alike; a bare `node -e 0` is timed beside them as the floor.
//   node time-hooks.mjs <old hooks dir> <new hooks dir> [rounds]
import { spawnSync } from "node:child_process";
import path from "node:path";

const [oldDir, newDir, rounds = "15"] = process.argv.slice(2);
const events = {
  "git status": { tool_name: "Bash", tool_input: { command: "git status" } },
  "npm run port -- X (dry run)": { tool_name: "Bash", tool_input: { command: "npm run port -- Core.Login" } },
};
const sets = { first: [oldDir, ["before-write.mjs", "model-preflight.mjs", "after-tool.mjs"]], now: [newDir, ["port-pre.mjs", "after-tool.mjs"]] };
const time = (args, input) => {
  const t = process.hrtime.bigint();
  spawnSync("node", args, { input, encoding: "utf8" });
  return Number(process.hrtime.bigint() - t) / 1e6;
};
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const floor = [];
const rows = {};
for (let r = 0; r < Number(rounds); r++) {
  floor.push(time(["-e", "0"], ""));
  for (const [label, ev] of Object.entries(events)) for (const [which, [dir, hooks]] of Object.entries(sets)) for (const h of hooks) {
    (rows[`${label}|${which}|${h}`] ??= []).push(time([path.join(dir, h)], JSON.stringify(ev)));
  }
}
console.log(`median of ${rounds} interleaved runs, ms (${new Date().toISOString()}); bare node -e 0: ${median(floor).toFixed(0)}`);
for (const label of Object.keys(events)) for (const [which, [, hooks]] of Object.entries(sets)) {
  const each = hooks.map((h) => [h, median(rows[`${label}|${which}|${h}`])]);
  const total = each.reduce((a, [, m]) => a + m, 0);
  console.log(`${label.padEnd(28)} ${which.padEnd(6)} ${hooks.length} processes, ${total.toFixed(0).padStart(4)} ms summed  (${each.map(([h, m]) => `${h} ${m.toFixed(0)}`).join(", ")})`);
}
