// SPB-216: point the given Studio Pro versions' JdkLocations (Java21/Java25) in %LOCALAPPDATA%\Mendix\Settings.sqlite at
// the JDK of that major version actually installed under C:\Program Files\Eclipse Adoptium. Backs the file up first
// (timestamped copy next to it). Only values naming a folder that doesn't exist are changed; every other byte stays.
// Usage: node fix-jdk.mjs [--dry] <version>...   The caller makes sure no Studio Pro of those versions is open.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const dry = args[0] === "--dry"; if (dry) args.shift();
const root = "C:\\Program Files\\Eclipse Adoptium";
const installed = fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, "bin", "java.exe")));
const pick = (major) => {
  const hits = installed.filter((d) => d.startsWith(`jdk-${major}.`)).sort();
  if (hits.length !== 1) throw new Error(`expected one installed JDK ${major} in ${root}, found ${hits.length}: ${hits.join(", ")}`);
  return path.join(root, hits[0]);
};
const file = path.join(process.env.LOCALAPPDATA, "Mendix", "Settings.sqlite");
const plan = [];
{
  const db = new DatabaseSync(file, { readOnly: true });
  for (const v of args) {
    const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(v);
    if (!row) { console.log(`${v}: no settings row`); continue; }
    const jdk = JSON.parse(row.Settings).JdkLocations ?? {};
    let text = row.Settings; const changes = [];
    for (const [key, val] of Object.entries(jdk)) {
      const m = /^Java(\d+)$/.exec(key);
      if (!m) continue;
      if (fs.existsSync(path.join(val, "bin", "java.exe"))) { console.log(`${v} ${key}: ${val} (installed, kept)`); continue; }
      const to = pick(m[1]);
      const from = JSON.stringify(val), into = JSON.stringify(to);
      if (text.split(from).length !== 2) throw new Error(`${v} ${key}: ${from} occurs ${text.split(from).length - 1} times in the row; nothing written`);
      text = text.replace(from, into);
      changes.push({ key, from: val, to });
    }
    if (changes.length) { JSON.parse(text); plan.push({ v, text, changes }); }
    for (const c of changes) console.log(`${v} ${c.key}: ${c.from} (not installed) -> ${c.to}`);
  }
  db.close();
}
if (dry || !plan.length) { console.log(dry ? "dry run: nothing written" : "nothing to change"); process.exit(0); }
const backup = `${file}.${new Date().toISOString().replace(/[:.]/g, "-")}.before-spb-216.bak`;
fs.copyFileSync(file, backup);
console.log(`backup: ${backup}`);
const db = new DatabaseSync(file);
for (const p of plan) {
  const n = db.prepare("update ModelerSettings set Settings = ? where Version = ?").run(p.text, p.v).changes;
  if (n !== 1) throw new Error(`${p.v}: update touched ${n} rows`);
}
for (const p of plan) console.log(`${p.v} now: ${JSON.stringify(JSON.parse(db.prepare("select Settings from ModelerSettings where Version = ?").get(p.v).Settings).JdkLocations)}`);
db.close();
