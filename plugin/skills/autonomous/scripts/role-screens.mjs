// Gate 6's look at each changed screen as each affected role, by script (SPB-052): signs in as each role's test
// account (the starter's Core 996 OneAccountPerRole accounts), reaches each screen by clicking named controls from the
// role's home page, takes a screenshot, and signs out. Uses the mendix-starter screen-demo library, so it runs from the
// app's workspace (it finds .claude/mendix-project.json and the test-account password there; never printed).
// Screenshots go to <servedDir>/<ticket>/screen-<role>-<screen>.png, and the list to screens.json beside them, which
// the summary page shows (page.mjs). A screen that can't be reached is recorded as missing, and the run exits 1.
// Usage (from the workspace): node <box>/role-screens.mjs --ticket <id> --roles RoleA,RoleB --screen home: --screen password:navMenu-2
//   --screen <name>:<control>,<control>,...   the mx-name of each control to click from the home page, in order
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cfg, validTicket } from "./approvals.mjs";

// this plugin's own screen-demo skill, two folders up from here
const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const ticket = opt("ticket");
const roles = (opt("roles") ?? "").split(",").filter(Boolean);
const screens = args.flatMap((x, i) => (x === "--screen" ? [args[i + 1]] : [])).map((s) => { const [name, clicks = ""] = s.split(":"); return { name, clicks: clicks.split(",").filter(Boolean) }; });
if (!validTicket(ticket) || !roles.length || !screens.length) { console.error("Usage: see the header of role-screens.mjs"); process.exit(1); }
const out = path.join(cfg.servedDir, ticket);
fs.mkdirSync(out, { recursive: true });
// the previous run's list goes first, so a run that fails at any point can never leave it standing as this run's
fs.rmSync(path.join(out, "screens.json"), { force: true });
const { startDemo } = await import(pathToFileURL(path.join(PLUGIN, "skills/screen-demo/scripts/demo-lib.mjs")).href);
const results = [];
// the library wants kebab-case names; its own recording of this run is deleted below (only the screenshots are kept)
const d = await startDemo({ ticket: ticket.toLowerCase(), name: `role-screens-${Date.now()}`, slowMo: 0 });
try {
  for (const role of roles) {
    // a role that can't sign in is recorded as missing on every screen, so no earlier run's picture stands in for it
    try { await d.signIn(role, `Signed in as ${role}`); } catch (e) {
      const why = `sign-in failed: ${e.message.split("\n")[0]}`;
      for (const s of screens) results.push({ role, screen: s.name, missing: why });
      console.log(`${role}: MISSING (${why})`);
      continue;
    }
    for (const s of screens) {
      const file = `screen-${role}-${s.name}.png`.replace(/[^\w.-]/g, "_");
      try {
        await d.go("/", `${role}: home`);
        for (const c of s.clicks) await d.click(c);
        await d.settle(1200);
        await d.page.screenshot({ path: path.join(out, file), fullPage: true });
        results.push({ role, screen: s.name, file, url: new URL(d.page.url()).pathname });
        console.log(`${role} / ${s.name}: ${file}`);
      } catch (e) {
        results.push({ role, screen: s.name, missing: e.message.split("\n")[0] });
        console.log(`${role} / ${s.name}: MISSING (${e.message.split("\n")[0]})`);
      }
    }
    await d.signOut();
  }
} finally {
  // finish() returns the saved .webm's path as text (with PAGE ERRORS after a newline); this run's own recording
  // isn't the demo, so only the screenshots are kept
  const fin = await d.finish().catch(() => "");
  try { if (fin) fs.rmSync(String(fin).split(/\r?\n/)[0], { force: true }); } catch {}
  // written even when the run dies part-way, with every role and screen it didn't reach marked missing
  for (const role of roles) for (const s of screens)
    if (!results.some((r) => r.role === role && r.screen === s.name)) results.push({ role, screen: s.name, missing: "not reached: the run stopped before it" });
  fs.writeFileSync(path.join(out, "screens.json"), JSON.stringify(results, null, 2) + "\n");
}
if (results.some((r) => r.missing)) process.exit(1);
