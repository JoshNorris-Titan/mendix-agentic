// SPB-300 criterion 3: how long Studio Pro's own vc_commit and vc_push take on a copy of a real 11.15.0 app (Ameristar), against
// the connection's 30 s limit. The calls alone, no suite checks. usage: node time-raw.mjs <out file> <rounds>
import { run, wait } from "./lib.mjs"; import { execFileSync } from "node:child_process";
const [file, rounds] = [process.argv[2], Number(process.argv[3] ?? 5)];
await run(file, async (s, w) => {
  const remote = () => execFileSync("git", ["-C", s.remote, "rev-parse", "main"], { encoding: "utf8" }).trim();
  s.log(`remote: ${s.git("remote", "-v").replace(/\s+/g, " ")}`); s.log(`lineEndingResetDone before: ${(() => { try { return s.git("config", "mendix.lineEndingResetDone"); } catch { return "not set"; } })()}`);
  const T = "Microflows$Microflow", flows = (await s.model.list(T)).map((u) => u.$QualifiedName).filter((n) => /^(Main|Core)\./.test(n)).slice(0, 40); s.log(`${flows.length} flows to change`);
  const timed = async (name, payload, landed) => {
    const t0 = Date.now(), r = await s.raw("execute_handler", { name, payload }).catch((e) => ({ text: e.message, error: true })), secs = ((Date.now() - t0) / 1000).toFixed(1);
    let late = ""; if (r.error) { for (let i = 0; i < 90 && !landed(); i++) await wait(1); late = `; landed: ${landed()} ${((Date.now() - t0) / 1000).toFixed(1)} s after the call`; }
    s.log(`${name}: ${secs} s: ${r.text.trim().slice(0, 300)}${late}`); return secs;
  };
  const times = [], done = s.watch();
  try {
    for (let i = 1; i <= rounds; i++) {
      const n = i === rounds ? 20 : 1;   // the last one is a big change
      for (const f of flows.slice(0, n)) await w.documentation(T, f, `round ${i} ${Date.now()}`);
      await wait(8); const before = s.git("rev-parse", "HEAD"), files = s.git("status", "--porcelain").split("\n").filter(Boolean).length;
      s.log(`round ${i}: ${files} file(s) changed`);
      const c = await timed("vc_commit", { message: `SPB-300: round ${i}` }, () => s.git("rev-parse", "HEAD") !== before); await wait(2);
      const p = await timed("vc_push", {}, () => remote() === s.git("rev-parse", "HEAD")); await wait(2);
      times.push([c, p]); s.log(`  HEAD ${s.git("log", "-1", "--format=%h %s")}; on the bare remote: ${remote() === s.git("rev-parse", "HEAD")}; left changed: ${s.git("status", "--porcelain").split("\n").filter(Boolean).length}`);
    }
  } finally { s.log(`Sign In boxes declined: ${done()}`); }
  s.log(`commit seconds: ${times.map((t) => t[0]).join(", ")}; push seconds: ${times.map((t) => t[1]).join(", ")}`);
});
