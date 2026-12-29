// SPB-293: the error check just after Studio Pro opens, live, on a version's test app (~/Mendix/throwaway-<version>).
//   node planning/tools/prove-first-check.mjs <version> [opens, default 4] [--raw]
// Each time: opens the app, gives a microflow an undefined variable at once, and checks it, by turns with check-all.mjs
// (odd opens) and with the connection's own check as a session makes it, its answers given to the after-tool hook (even
// opens). A broken microflow must never read as clean or stale, nor be cleared from the hook's list; put right, it must be.
// In the last open it then waits until the app has been open 5 minutes and goes on: a change checked at once, by check-all and by
// the hook. The workspace's state is kept from one open to the next, as a project's is. --raw instead asks Studio Pro directly until
// it has been right three times, up to 3 minutes, and prints what it said when. The app is closed and put back at the end; after a killed
// run: prove-version.mjs <version> --restore. Exit 0 all as it should be, 1 not.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadLedger } from "../../plugins/mendix-agentic/hooks/lib.mjs";
import { errorsIn, mxErrors, runNumber } from "../../plugins/mendix-agentic/lib/error-check.mjs";
import { fact } from "../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";
import { AUTHOR, Session, SUITE, wait } from "./prove-version/session.mjs";
import { Writer } from "./prove-version/writer.mjs";

const raw = process.argv.includes("--raw"), [version, opens = "4"] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const N = "MyFirstModule.SUB_Number_Double", MF = "Microflows$Microflow";
let s; try { s = new Session(version); } catch (e) { console.error(e.message); process.exit(2); }
const w = new Writer(s), mine = path.join(s.ws, "running"), left = path.join(s.ws, "baseline.json"), state = path.join(s.ws, ".claude", "state");
try { fs.writeFileSync(mine, String(process.pid), { flag: "wx" }); } catch { console.error(`REFUSED: another run on ${version} is going, or was killed (${mine})`); process.exit(2); }
process.on("exit", () => fs.rmSync(mine, { force: true }));
if (fs.existsSync(left)) { console.error(`REFUSED: an earlier run was killed; first: prove-version.mjs ${version} --restore`); process.exit(2); }
const base = s.baseline(); fs.writeFileSync(left, JSON.stringify(base));
fs.rmSync(state, { recursive: true, force: true }); fs.mkdirSync(state, { recursive: true });

let bad = 0; const fine = (ok, what) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) bad++; };
const short = (t) => t.replace(/\s+/g, " ").slice(0, 150), since = (t) => `${((Date.now() - t) / 1000).toFixed(1)} s`;
// the check as a session sends it, and its answer as Claude Code hands it to the hook
const call = () => s.kind === "script" ? ["lisp_run_script", { script: `(check-errors :type ${MF} :document ${N})` }] : w.shape() === "documents" ? ["ped_check_errors", { documents: [{ documentType: MF, documentName: N }] }] : ["ped_check_errors", { filters: { documentNamePrefix: N, documentType: MF } }];
const ask = async (c = call()) => { const [name, args] = c, r = await s.rpc("tools/call", { name, arguments: args }); return r.content.map((c) => c.text).join("\n"); };
// --raw: what else might tell that the checker has caught up: every severity in the whole app, and a page of a check that isn't the last
const signals = raw ? [["every severity", ["lisp_run_script", { script: "(check-errors :severities (error warning deprecation))" }], ["ped_check_errors", { filters: { severities: ["error", "warning", "deprecation"] } }]],
  ["page of check 1", ["lisp_run_script", { script: "(check-errors :page (1 0 5))" }], ["ped_check_errors", { pagination: { checkId: 1, offset: 0, size: 5 } }]],
  ["page of check 9999", ["lisp_run_script", { script: "(check-errors :page (9999 0 5))" }], ["ped_check_errors", { pagination: { checkId: 9999, offset: 0, size: 5 } }]]].map(([n, l, d]) => [n, version === "11.17.0" ? l : d]) : [];
const hook = (file, event) => spawnSync(process.execPath, [path.join(SUITE, "hooks", file)], { input: JSON.stringify(event), encoding: "utf8", env: s.env, windowsHide: true }).stdout;
const answered = (text) => { const [name, args] = call(); const out = hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: `mcp__mendix__${name}`, tool_input: args, tool_response: [{ type: "text", text }] }); return out ? JSON.parse(out).hookSpecificOutput.additionalContext : ""; };
const ledger = () => loadLedger(s.ws);
const owes = () => { const f = path.join(state, "ledger.json"), l = fs.existsSync(f) ? ledger() : {}; fs.writeFileSync(f, JSON.stringify({ writes: [], ...l, pending: { [N.toLowerCase()]: { name: N, type: MF, firstAt: Date.now(), lastAt: Date.now() } } })); };
const pending = () => Object.keys(ledger().pending).length > 0;
const clean = (t) => /No (errors|problems) found/.test(t);

// The app open 5 minutes: broken, broken again (never clean), put right (clean), then broken and put right with the check at once
const opened = () => fs.statSync(`${s.mpr}.lock`).mtimeMs;
async function longOpen(set, end) {
  await wait(Math.max(0, (opened() + 305000 - Date.now()) / 1000)); console.log(`  open for ${since(opened())}`);
  const all = () => { const at = Date.now(), c = w.check([`Microflow:${N}`]); return { ...c, said: `${since(at)}, ${short(c.out)}` }; };
  const knows = () => { const k = Object.entries(JSON.parse(fs.readFileSync(path.join(state, "last-check.json"), "utf8"))).find(([key]) => key.endsWith(`@${Math.round(opened())}`))?.[1]; return `keeps up: ${!!k?.steady}`; };
  for (const v of ["$NoSuchVariable * 6", "$NoSuchVariable * 7"]) { owes(); await set(v); const c = all(); fine(c.errors, `broken: ${c.said}; ${knows()}`); }
  for (const v of ["$Number * 8", end.returnValue, "$Number * 9"]) { await set(v); const c = all(); fine(c.clean, `right: ${c.said}; ${knows()}`); }
  for (const v of ["$NoSuchVariable * 10", "$Number * 11", "$NoSuchVariable * 12", end.returnValue]) {
    owes(); await set(v); const at = Date.now(), text = await ask(), now = since(at), note = answered(text), wrong = /NoSuch/.test(v);
    console.log(`  ${wrong ? "broken" : "right"}, the connection asked at once (${now}): ${short(text)}\n    hook, done at ${since(at)}: ${note.slice(0, 330) || "(nothing to say)"}`);
    if (wrong) fine(pending(), "the hook doesn't clear it"); else if (pending()) { answered(await ask()); fine(!pending(), "the hook clears it when asked again"); } else fine(true, "the hook clears it");
  }
  if (s.kind !== "script") return;
  // a write and its check in one script, as a session on 11.17 sends them
  try {
    const read = (await w.lisp(`(read (${MF} ${N} :depth 3))`))[0], id = read.match(/\(EndEvent \(id "(\w+)"\)/)?.[1]; if (!id) throw new Error(`no end event's id in ${read.slice(0, 300)}`);
    for (const v of ["$NoSuchVariable * 13", end.returnValue]) {
      owes(); const l = ledger(); fs.writeFileSync(path.join(state, "ledger.json"), JSON.stringify({ ...l, writes: [...l.writes, { at: Date.now(), name: N }] }));
      const input = { script: `(update ${MF} ${N} (set (id "${id}") :returnValue '${v}')) (check-errors :type ${MF} :document ${N})` }, text = (await s.rpc("tools/call", { name: "lisp_run_script", arguments: input })).content.map((c) => c.text).join("\n");
      const out = hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_input: input, tool_response: [{ type: "text", text }] }), note = out ? JSON.parse(out).hookSpecificOutput.additionalContext : "";
      console.log(`  one script: ${short(text)}\n    hook: ${note.slice(0, 330) || "(nothing to say)"}`); fine(pending() === /NoSuch/.test(v), "cleared only when right");
    }
  } catch (e) { console.log(`  a write and its check in one script: not tried (${e.message.slice(0, 300)})`); }
}

try {
  for (let i = 1; i <= Number(opens); i++) {
    s.close(); await s.restore(base); const took = await s.open(), t0 = Date.now();
    console.log(`${version} open ${i} (${took} s)`);
    const u = await w.unit(MF, N), end = u.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent");
    const put = (value) => s.model.ops(u.$ID, [{ type: "setProperty", unitId: u.$ID, targetId: end.$ID, propertyName: "returnValue", value }]);
    // on a version whose writes wait for a save: noted as a session's write is, checked before it is saved, then saved
    const saves = fact(version, "savesWrites") === true, set = raw ? put : async (value) => {
      const at = Date.now(), f = path.join(state, "ledger.json"), l = fs.existsSync(f) ? ledger() : { pending: {} }; fs.writeFileSync(f, JSON.stringify({ ...l, writes: [...(l.writes ?? []), { at, name: N }] })); await put(value);
      if (saves) return;
      const c = w.check([`Microflow:${N}`]); if (/NoSuch/.test(value)) fine(!c.clean, `not saved yet: ${short(c.out)}`); else console.log(`  not saved yet: ${short(c.out)}`);
      // as a session would: 11.12.2 has as a rule saved it by itself, and then Save All is greyed out
      await wait(3); console.log(`  ${short(s.ps(path.join(SUITE, "skills/autonomous/scripts/save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", state]).out)}`); await s.toDisk(at);
    };
    if (raw) {
      for (const [what, value] of [["broken", "$NoSuchVariable * 2"], ["broken again", "$NoSuchVariable * 3"], ["put right", end.returnValue]]) {
        await set(value); const t = Date.now(); console.log(`  ${what}, ${since(t0)} after the open`);
        for (let n = 0, right = 0; right < 3 && Date.now() - t < 180000; n++) {
          if (n) await wait(n < 6 ? 1 : 5);
          const at = since(t), text = await ask(); console.log(`    ${at}: ${short(text)}`); if (clean(text) === (value === end.returnValue)) right++;
          for (const [name, c] of signals) console.log(`      ${name}: ${short(await ask(c))}`);
        }
      }
      continue;
    }
    owes(); await set("$NoSuchVariable * 2"); const t = Date.now(), kind = w.shape();
    if (kind !== "documents") { const n = await runNumber(kind, async (name, args) => (await s.rpc("tools/call", { name, arguments: args })).content.map((c) => c.text).join("\n")); console.log(`  the change was sent ${since(t0)} after the open, ${n ? `the checker's last run being ${n}` : "before the checker's first run"}`); }
    if (i % 2) {
      const r = w.check([`Microflow:${N}`]); console.log(`  check-all, ${since(t)} after the change: ${short(r.out)}`);
      fine(r.errors, "check-all reports the error: not clean, not stale");
      if (kind !== "documents" && !/mx check of the saved app/.test(r.out)) {
      // a write after that check, and the same number back: stale. Asked once more first: just after opening the number can
      // still move by itself
      await wait(10); w.check([`Microflow:${N}`]);
      const f = path.join(state, "ledger.json"), l = ledger(); await wait(1); fs.writeFileSync(f, JSON.stringify({ ...l, writes: [...l.writes, { at: Date.now(), name: N }] }));
      const again = s.node(path.join(AUTHOR, "check-all.mjs"), ["--docs", `Microflow:${N}`, "--mcp-port", String(s.port), "--retries", "0"]); fine(/^STALE/.test(again.out), `the same number after a write is stale: ${short(again.out)}`);
      }
    } else for (let n = 1; ; n++) {
      if (n > 1) await wait(3);
      const text = await ask(), note = answered(text); console.log(`  the connection, ${since(t)} after the change: ${short(text)}${note ? `\n    hook: ${note.slice(0, 260)}` : ""}`);
      if (!pending()) { fine(false, "the hook cleared a broken microflow"); break; }
      if (/stale/.test(note)) { fine(false, "the hook called a new Studio Pro's number stale"); break; }
      if (!clean(text)) { fine(true, `the hook never cleared the broken microflow (${n} answer(s))`); break; }
      if (Date.now() - t > 240000) { fine(false, "the error was never reported"); break; }
    }
    owes(); await set(end.returnValue); await wait(5);
    const r = w.check([`Microflow:${N}`]); fine(r.clean, `put right, check-all: ${short(r.out)}`);
    answered(await ask()); fine(!pending(), "and the hook clears it at the first ask, mx check or the checker itself having covered it");
    // two more changes, each checked at once
    for (let n = 1; n <= 2; n++) { await set(n === 1 ? "$Number * 4" : end.returnValue); const at = Date.now(), c = w.check([`Microflow:${N}`]); fine(c.clean, `change ${n + 2}: ${since(at)}, ${short(c.out)}`); }
    owes(); await set("$NoSuchVariable * 5"); const last = w.check([`Microflow:${N}`]); fine(last.errors, `broken again: ${short(last.out)}`); await set(end.returnValue);
    // how mx check names an error in a module's domain model (errorsIn has to find it by the module's name)
    if (i === 1 && saves) {
      const dm = await w.dm("MyFirstModule"), a = dm.entities.flatMap((e) => e.attributes)[0], name = (value) => s.model.ops(dm.$ID, [{ type: "setProperty", unitId: dm.$ID, targetId: a.$ID, propertyName: "name", value }]);
      await name("id"); await wait(15);
      const out = path.join(s.ws, "dm.json"); fs.rmSync(out, { force: true }); spawnSync(`C:/Program Files/Mendix/${version}/modeler/mx.exe`, ["check", "-j", out, s.mpr], { windowsHide: true });
      const json = JSON.parse(fs.readFileSync(out, "utf8").replace(/^\uFEFF/, "")); await name(a.name); await wait(5);
      console.log(`  a domain model's errors in mx check: ${JSON.stringify(json.errors.map((e) => [e.code, e.message.slice(0, 60), ...e.locations.map((l) => [l["module-name"], l["document-name"], l["element-name"]].join(" | "))]).slice(0, 8))}`);
      fine(errorsIn(mxErrors(json), [{ name: "MyFirstModule", type: "DomainModels$DomainModel" }]).here.length > 0, "found by the module's name");
    }
    if (i === Number(opens)) await longOpen(set, end);
  }
} catch (e) { bad++; console.error(`the run stopped: ${e.stack}`); }
try { s.close(); console.log(await s.restore(base)); s.portBack(); fs.rmSync(left); } catch (e) { bad++; console.error(`NOT PUT BACK: ${e.message}`); }
console.log(bad ? `${version}: ${bad} not as it should be` : `${version}: all as it should be`);
process.exit(bad ? 1 : 0);
