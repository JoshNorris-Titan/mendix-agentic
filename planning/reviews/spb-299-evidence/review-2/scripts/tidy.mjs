// node tidy.mjs <version> [script args...]: a test app another run left with nothing but a new transaction id in its .mpr is put
// back (copy kept); anything else is left alone and this stops. Then runs the one command given, once.
import { DatabaseSync } from "node:sqlite"; import fs from "node:fs"; import path from "node:path"; import { execFileSync, spawnSync } from "node:child_process";
const [v, ...cmd] = process.argv.slice(2), d = `C:/Users/josh52/Mendix/throwaway-${v}`, keep = path.join(import.meta.dirname, "left-by-others");
const g = (...a) => execFileSync("git", ["-C", d, ...a], { maxBuffer: 1 << 28 });
const st = g("status", "--porcelain", "-uall").toString().trim();
if (st) {
  if (st !== "M Throwaway.mpr") { console.log(`left alone, not only a transaction id:\n${st}`); process.exit(3); }
  if (fs.existsSync(`${d}/Throwaway.mpr.lock`)) { console.log("left alone: the app is open"); process.exit(3); }
  fs.mkdirSync(keep, { recursive: true }); const at = path.join(keep, `${v}-${Date.now()}.mpr`), was = at + ".was"; fs.copyFileSync(`${d}/Throwaway.mpr`, at); fs.writeFileSync(was, g("show", "HEAD:Throwaway.mpr"));
  const rd = (f) => { const db = new DatabaseSync(f, { readOnly: true }), o = db.prepare("select name, sql from sqlite_master order by name").all().map((r) => [r.name, r.sql, r.name === "_Transaction" || !/^create table/i.test(r.sql ?? "") ? "" : db.prepare(`select * from "${r.name}"`).all().map((x) => JSON.stringify(x, (k, y) => y instanceof Uint8Array ? Buffer.from(y).toString("hex") : y)).sort()]); db.close(); return JSON.stringify(o); };
  if (rd(at) !== rd(was)) { console.log("left alone: the .mpr differs in more than its transaction id"); process.exit(3); }
  g("restore", "--", "Throwaway.mpr"); console.log(`put back a transaction id another run left in Throwaway.mpr; copy: ${at}`);
}
process.exit(spawnSync(process.execPath, ["--no-warnings", ...cmd], { stdio: "inherit" }).status ?? 1);
