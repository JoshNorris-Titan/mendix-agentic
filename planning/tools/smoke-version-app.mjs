// SPB-255: opens the test app of one or more versions (make-version-app.mjs) in its own Studio Pro, one after another,
// asks its connection for the tool list and the app's errors, writes what it found to <evidence>/<version>.json (and the
// tool schemas to <version>.tools.json), and closes it. Read-only: nothing in the app is changed.
//   node planning/tools/smoke-version-app.mjs <version | app> [...] [--evidence <dir>] [--config <apps.json>] [--pane] [--keep-open]
// --pane also reads Studio Pro's own Errors pane (read-errors-pane.ps1: it takes the mouse for a few clicks), the only place
// App Settings shows on 11.12 to 11.14. An apps.json key instead of a version opens that app and looks only for the
// Java errors: in the pane, and through the connection where it can check App Settings (11.15 up).
// The error check covers App Settings (where a wrong Java path shows: CE6208, CE9803) and the base's own documents, or
// the whole app where the connection can (lisp_run_script). Exit 1 when a version doesn't open, answer or check clean.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { loadApps } from "./apps.mjs";

const here = import.meta.dirname, argv = process.argv.slice(2);
const at = argv.indexOf("--evidence"), out = at >= 0 ? argv.splice(at, 2)[1] : path.join(here, "..", "reviews", "spb-255-evidence");
const ci = argv.indexOf("--config"), config = ci >= 0 ? path.resolve(argv.splice(ci, 2)[1]) : path.join(here, "apps.json");
const pane = argv.includes("--pane"), keep = argv.includes("--keep-open"), versions = argv.filter((a) => !a.startsWith("--"));
if (!versions.length) { console.error("usage: node smoke-version-app.mjs <version> [...]"); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const ps = (script, app) => spawnSync("powershell", ["-NoProfile", "-File", path.join(here, script), "-App", app, "-Config", config], { encoding: "utf8", windowsHide: true, timeout: 1000000 });
const M = "MyFirstModule";
const DOCS = [["Settings$ProjectSettings"], ["Security$ProjectSecurity"], ["DomainModels$DomainModel", M], ["Pages$Page", `${M}.Order_Page`], ["Microflows$Microflow", `${M}.ACT_Order_Caller`], ["Microflows$Microflow", `${M}.UT_SUB_Number_Double_Doubles`]];

for (const v of versions) {
  const cfg = loadApps(config), all = cfg.apps, own = v in all, app = own ? v : `throwaway-${v}`, rec = { version: own ? all[v].version ?? cfg.version : v, ...(own && { app }) }, t0 = Date.now();
  try {
    const o = ps("open-app.ps1", app);
    rec.openSeconds = Math.round((Date.now() - t0) / 1000);
    if (o.status !== 0) throw new Error(`open-app: ${(o.stderr || o.stdout || String(o.error)).trim().slice(-900)}`);
    const { rpc } = await connect(all[app].port, { timeoutMs: 60000, client: "spb-255" });
    const tools = (await rpc("tools/list", {})).tools;
    if (!own) fs.writeFileSync(path.join(out, `${v}.tools.json`), JSON.stringify(tools, null, 1));
    rec.tools = tools.map((t) => t.name).sort();
    // the first check after opening can still be running: "checking is taking longer than usual" (11.15 up), or no
    // answer within the time limit (11.12). Neither is a result, so ask again, up to 12 times.
    const call = async (name, args, left = 12) => {
      let text;
      try { const r = await rpc("tools/call", { name, arguments: args }); text = `${r.isError ? "TOOL ERROR " : ""}${resultText(r)}`; }
      catch (e) { if (e.name !== "TimeoutError" || !left) throw e; }
      if (text !== undefined && (!left || !/checking is taking longer than usual/i.test(text))) return text;
      rec.waits = (rec.waits ?? 0) + 1;
      await new Promise((r) => setTimeout(r, 10000));
      return call(name, args, left - 1);
    };
    const script = tools.find((t) => t.name === "lisp_run_script"), check = tools.find((t) => t.name === "ped_check_errors");
    rec.checks = {};
    if (own && !script && !check.inputSchema.properties.filters) ;   // 11.12 to 11.14: only the pane can say
    else if (script) { const p = Object.keys(script.inputSchema.properties); rec.scriptArgs = p; rec.checks["whole app"] = await call("lisp_run_script", { [p.includes("script") ? "script" : p[0]]: "(check-errors)" }); }
    else {
      rec.checkForm = Object.keys(check.inputSchema.properties).join(",");
      for (const [documentType, name] of own ? DOCS.slice(0, 1) : DOCS) {
        if (check.inputSchema.properties.filters) { rec.checks[name ?? documentType] = await call("ped_check_errors", { filters: { documentType, ...(name && { documentNamePrefix: name }) } }); continue; }
        // the documents form (11.12 to 11.14) wants a name for App Settings and App Security too: try what it may take
        for (const documentName of name ? [name] : ["", documentType.split("$")[1], documentType]) {
          const t = rec.checks[name ?? documentType] = await call("ped_check_errors", { documents: [{ documentType, documentName }] });
          if (/No errors found/i.test(t)) { rec.names = { ...rec.names, [documentType]: documentName }; break; }
        }
      }
    }
    // with the pane read, "No API registered" or "not found" (App Settings and App Security on 11.12 to 11.14) is the pane's to answer
    rec.clean = Object.values(rec.checks).every((t) => /No (errors|problems) found/i.test(t) || (pane && /No API registered|qualified name "(Settings|Security)\$Project\w+" not found/.test(t)));
    if (pane || own) {
      const r = spawnSync("powershell", ["-NoProfile", "-File", path.join(here, "read-errors-pane.ps1"), "-Mpr", path.resolve(all[app].mpr), "-Shot", path.join(path.resolve(out), `${v}-errors-pane.png`)], { encoding: "utf8", windowsHide: true, timeout: 600000 });
      try { rec.pane = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1)); } catch { throw new Error(`read-errors-pane: ${(r.stderr || r.stdout || String(r.error)).trim().slice(-600)}`); }
      const said = Object.values(rec.checks);
      rec.javaErrors = [...rec.pane.rows, ...said].filter((x) => /CE6208|CE9803/.test(x));
      // an app of its own may have other errors. Then the pane's rows aren't enough (it draws only those in view): the
      // connection must have checked App Settings
      const ruledOut = rec.pane.errors === 0 || (said.length > 0 && said.every((t) => !/TOOL ERROR|taking longer than usual/i.test(t)));
      rec.clean = rec.pane.settled && rec.pane.checked && !rec.javaErrors.length && (own ? ruledOut : rec.clean && rec.pane.errors === 0);
    }
  } catch (e) { rec.error = e.message; }
  // an app of its own that open-app refused may be someone's open Studio Pro: not ours to close
  if (own && /^open-app:/.test(rec.error ?? "")) rec.closed = "not closed: this run didn't open it";
  else if (!keep && rec.openSeconds) { const c = ps("close-app.ps1", app); rec.closed = c.status === 0 ? true : (c.stderr || c.stdout).trim(); }
  fs.writeFileSync(path.join(out, `${v}.json`), JSON.stringify(rec, null, 1));
  if (rec.error || !rec.clean || (!keep && rec.closed !== true)) process.exitCode = 1;
  console.log(`${v}: ${rec.error ? `FAILED ${rec.error}` : `opened in ${rec.openSeconds} s, ${rec.tools.length} tools, ${rec.clean ? (own ? "no Java errors" : "clean") : `CHECK ${JSON.stringify([rec.javaErrors, rec.checks]).slice(0, 500)}`}${rec.pane ? `, pane ${rec.pane.counts.join(", ")}${rec.pane.settled ? "" : " NOT SETTLED"}${rec.pane.checked ? "" : " (its Check now button wasn't found, so not a result: run it again)"}` : ""}`}; closed ${rec.closed}`);
}
