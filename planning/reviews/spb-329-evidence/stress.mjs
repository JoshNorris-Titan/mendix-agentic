import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process";
const [, , lib, runs] = process.argv, LIB = JSON.stringify("file:///" + lib.replaceAll("\\", "/"));
let lost = 0, late = 0; const t0 = Date.now(); let ran = 0;
for (let r = 0; r < +runs && Date.now() - t0 < 105000; r++) {
  const ws = fs.mkdtempSync(path.join(import.meta.dirname, "st-")), go = path.join(ws, "go"); fs.mkdirSync(path.join(ws, ".claude/state"), { recursive: true });
  const code = (n, k) => `const fs = await import("node:fs"); const L = await import(${LIB}); while (!fs.existsSync(${JSON.stringify(go)})) await new Promise(r=>setTimeout(r,5)); for (let i=0;i<${k};i++) L.recordWrites(${JSON.stringify(ws)}, {tool_use_id:"w${n}-"+i}, [{name:"N.D${n}_"+i,type:""}]);`;
  const ps = [...Array(8).keys()].map((n) => [n, 1 + n * 3]).map(([n, k]) => new Promise((ok) => { const p = spawn(process.execPath, ["--input-type=module", "-e", code(n, k)], { stdio: ["ignore", "ignore", "inherit"] }); p.on("close", ok); }));
  await new Promise((r) => setTimeout(r, 400)); fs.writeFileSync(go, ""); await Promise.all(ps);
  const L = await import(JSON.parse(LIB)); late += fs.readdirSync(path.join(ws, ".claude/state")).filter((f) => /late/.test(f)).length;
  const n = Object.keys(L.loadLedger(ws).pending).length; if (n !== 92) { lost++; console.log("run", r, "kept", n, "of 92"); } ran++;
  fs.rmSync(ws, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
console.log({ ran, lost, late, s: (Date.now() - t0) / 1000 });
