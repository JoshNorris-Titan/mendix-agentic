// SPB-300 criteria 2 to 4 on the copy of a real 11.15.0 app: Claude's own commit and push with the suite's hooks around them, the
// guard's check for errors included, each timed; then the same with an error in the app. usage: node route-real.mjs <out file> <rounds>
import { run, wait } from "./lib.mjs"; import { execFileSync } from "node:child_process";
const [file, rounds] = [process.argv[2], Number(process.argv[3] ?? 4)];
await run(file, async (s, w) => {
  const remote = () => execFileSync("git", ["-C", s.remote, "rev-parse", "main"], { encoding: "utf8" }).trim(), secs = (t) => ((Date.now() - t) / 1000).toFixed(1);
  const T = "Microflows$Microflow", flows = (await s.model.list(T)).filter((u) => /^(Main|Core)\./.test(u.$QualifiedName)).slice(0, 40), done = s.watch(), times = [];
  const step = async (name, payload) => {
    const e = { tool_name: "mcp__mendix__execute_handler", tool_input: { name, payload }, tool_use_id: `${name}-${Date.now()}` }; let pre, t = Date.now();
    for (let i = 0; i < 6; i++) { t = Date.now(); pre = s.hook("guard-handlers", { hook_event_name: "PreToolUse", ...e }).out; s.log(`  guard for ${name}: ${secs(t)} s: ${pre.slice(0, 700)}`); if (!/still being checked/.test(pre)) break; await wait(30); }
    if (/"deny"/.test(pre)) return null;
    t = Date.now(); const r = await s.raw("execute_handler", { name, payload }).catch((x) => ({ text: x.message, error: true })), took = secs(t);
    t = Date.now(); const post = s.hook("after-vc", { hook_event_name: r.error ? "PostToolUseFailure" : "PostToolUse", ...e, ...(r.error ? { error: r.text } : { tool_response: [{ type: "text", text: r.text }] }) }).out;
    s.log(`  ${name}: ${took} s: ${r.text.trim().slice(0, 200)}\n  after-vc (${secs(t)} s): ${post}`); times.push(`${name} ${took}`); return took;
  };
  try {
    for (let i = 1; i <= rounds; i++) {
      for (const f of flows.slice(0, i === rounds ? 20 : 1)) await w.documentation(T, f.$QualifiedName, `route ${i} ${Date.now()}`);
      await wait(8); s.log(`round ${i}: ${s.git("status", "--porcelain").split("\n").filter(Boolean).length} file(s) changed`);
      await step("vc_commit", { message: `SPB-300: route ${i}` }); await wait(2); await step("vc_push", {}); await wait(2);
      s.log(`  HEAD ${s.git("log", "-1", "--format=%h %s")}; on the bare remote: ${remote() === s.git("rev-parse", "HEAD")}`);
    }
    // an error: a microflow's end that returns a variable that isn't there
    let u, end; for (const f of await s.model.list(T)) { u = await s.model.get(f.$ID); end = u.objectCollection?.objects.find((o) => o.$Type === "Microflows$EndEvent" && o.returnValue); if (end) break; }
    if (!end) throw new Error("no microflow with a return value");
    const set = (value) => s.model.ops(u.$ID, [{ type: "setProperty", unitId: u.$ID, targetId: end.$ID, propertyName: "returnValue", value }]), before = s.git("rev-parse", "HEAD");
    try { await set("$NoSuchVariable"); await wait(10); s.log(`with an error in ${u.name}:`); await step("vc_commit", { message: "SPB-300: over an error" }); s.log(`  HEAD moved: ${s.git("rev-parse", "HEAD") !== before}`); }
    finally { await set(end.returnValue); await wait(10); }
    s.log("put right:"); await step("vc_commit", { message: "SPB-300: put right" }); await step("vc_push", {}); s.log(`  HEAD ${s.git("log", "-1", "--format=%h %s")}; on the bare remote: ${remote() === s.git("rev-parse", "HEAD")}; left changed: ${s.git("status", "--porcelain").split("\n").filter(Boolean).length}`);
  } finally { s.log(`Sign In boxes declined: ${done()}`); }
  s.log(times.join(", "));
});
