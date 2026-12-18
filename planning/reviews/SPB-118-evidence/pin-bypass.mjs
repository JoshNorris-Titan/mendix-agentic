// SPB-118 review fix 1 evidence: copy the plugin (its tests included) to a temp folder, put each way around the raw-search
// pin into the copy's convert-ui.ps1 (and a second copy of the allowed line), and run the copy's own pin test.
// Usage: node pin-bypass.mjs <plugin folder>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const src = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "spb118-pin-"));
const copy = path.join(tmp, "mendix-agentic");
fs.cpSync(src, copy, { recursive: true, filter: (s) => !path.relative(src, s).split(path.sep).includes("node_modules") });
const target = path.join(copy, "skills", "autonomous", "scripts", "convert-ui.ps1");
const clean = fs.readFileSync(target, "utf8");
const run = () => spawnSync(process.execPath, ["--test", "--test-name-pattern", "no script in the plugin makes", path.join(copy, "test", "uia-find.test.mjs")], { encoding: "utf8" });
const summary = (r) => { const p = /ℹ pass (\d+)/.exec(r.stdout)?.[1], f = /ℹ fail (\d+)/.exec(r.stdout)?.[1]; const why = /searches outside Find-Uia: [^\n']*|the allowed line is there \d+ times, not \d+/.exec(r.stdout)?.[0] || ""; return `exit ${r.status}, pass ${p}, fail ${f}${why ? `; ${why}` : ""}`; };
console.log(`copy: ${copy}`);
console.log(`clean copy: ${summary(run())}`);
const allowed = "      $found = @($el.FindAll($scope, $cond))";
for (const form of ["$r = $main.findall($Desc, $Any)", "$r = $main.FINDFIRST($Desc, $Any)", "$r = $main.FindAll.Invoke($Desc, $Any)",
  "$r = $main.'FindAll'($Desc, $Any)", "$r = $main.\"FindFirst\"($Desc, $Any)", "$f = $main.FindAll; $r = $f.Invoke($Desc, $Any)", allowed]) {
  fs.writeFileSync(target, `${clean}\n${form}\n`);
  console.log(`convert-ui.ps1 + ${JSON.stringify(form)}: ${summary(run())}`);
}
fs.writeFileSync(target, clean);
const uia = path.join(copy, "skills", "autonomous", "scripts", "uia.ps1");
fs.appendFileSync(uia, `\nfunction Sneak($el) {\n${allowed}\n}\n`);
console.log(`uia.ps1 + a second copy of the allowed line: ${summary(run())}`);
fs.rmSync(tmp, { recursive: true, force: true });
