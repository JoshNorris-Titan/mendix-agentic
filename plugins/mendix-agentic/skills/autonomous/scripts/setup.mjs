// Switches the autonomous mode on (or off) for a workspace. Run from the workspace root.
//   node setup.mjs [--review-port <n>] [--model-port <n>] [--app <id>] [--studio-pro-args "<a> <b>"]
//                  [--commit-via git|studio-pro] [--load-plugin | --no-load-plugin]
//   node setup.mjs --off
// On: writes its own keys into the "autonomous" block of .claude/mendix-project.json (app id, review page port, model service port,
// Studio Pro start-up switches, how commit.mjs commits, and whether the kickoff loads the plugin into the run's
// sessions: for a workspace that doesn't enable it itself, so Josh's own sessions there never load it), keeping any
// other key the block already has (reviewLink, runConfiguration; a reviewLink naming the old review port is dropped,
// with a note, when the review port moves), pre-approves the workspace's `mendix` MCP server in .claude/settings.json, makes
// work/tickets/, and checks the .gitignore keeps .claude/state/ (where runs, approvals and review pages live) out of
// the backup. Tool permissions are left alone: kickoff.ps1 gives its unattended sessions the tools they need itself.
// Both files are read before either is written, so a file that won't parse changes nothing.
// The app id and the two ports come from setup-ids.mjs: a default that another workspace beside this one, one listed on
// this machine (or a model-service token) already uses moves on to a free one; a given one that collides is refused.
// It then lists this workspace on the machine (%LOCALAPPDATA%\mendix-agentic\workspaces), so the next one sees it, and,
// while it holds the machine's setup lock, removes the list's entries for folders that are gone (pruneWorkspaces).
// Off: removes the block; the approval hook and the run scripts then leave the workspace alone. Settings stay.
// Changes nothing else; prints what it did and anything left for a person.
import fs from "node:fs";
import path from "node:path";
import { decodeText } from "../../../lib/settings.mjs";
import { listWorkspace, lockMachine, pickIds, pruneWorkspaces, writeOff } from "./setup-ids.mjs";

const ws = process.cwd();
const projectFile = path.join(ws, ".claude", "mendix-project.json");
if (!fs.existsSync(projectFile)) { console.error(`REFUSED: ${projectFile} is missing; run from the workspace root of a mendix-agentic project`); process.exit(1); }
const args = process.argv.slice(2);
const SWITCHES = ["--review-port", "--model-port", "--app", "--studio-pro-args", "--commit-via", "--load-plugin", "--no-load-plugin", "--off"];
// an option it doesn't know (a typo, --help) refuses before anything is written, rather than switching on with defaults
const VALUED = ["--review-port", "--model-port", "--app", "--studio-pro-args", "--commit-via"];
const unknown = args.filter((a, i) => !SWITCHES.includes(a) && !VALUED.includes(args[i - 1]));
if (unknown.length) { console.error(`REFUSED: unknown option ${unknown.join(", ")}; the options are ${SWITCHES.join(", ")} (see the top of setup.mjs); nothing was changed`); process.exit(1); }
const opt = (n) => {
  const i = args.indexOf(`--${n}`);
  if (i < 0) return undefined;
  // a value that looks like an option is a forgotten value (only Studio Pro's own switches start with a dash)
  if (n !== "studio-pro-args" && args[i + 1]?.startsWith("-")) { console.error(`REFUSED: --${n} needs a value, not ${args[i + 1]}; nothing was changed`); process.exit(1); }
  if (args[i + 1] === undefined || SWITCHES.includes(args[i + 1])) { console.error(`REFUSED: --${n} needs a value; nothing was changed`); process.exit(1); }
  return args[i + 1];
};
const readJson = (file) => {
  try { return JSON.parse(decodeText(fs.readFileSync(file)).replace(/^\uFEFF/, "")); } // UTF-8 or UTF-16, BOM or not
  catch (e) { console.error(`REFUSED: ${file} isn't valid JSON (${e.message}); nothing was changed`); process.exit(1); }
};
const project = readJson(projectFile);
const settingsFile = path.join(ws, ".claude", "settings.json");
const settings = fs.existsSync(settingsFile) ? readJson(settingsFile) : {};
const writeJson = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n");
const done = [];

if (args.includes("--off")) {
  // the app id and ports are kept aside (gitignored state, with this workspace's path), so switching on again keeps
  // them and the model-service token
  if (project.autonomous?.app) writeOff(ws, project.autonomous);
  delete project.autonomous;
  writeJson(projectFile, project);
  console.log("autonomous mode off: the block is gone from .claude/mendix-project.json; settings left as they were");
  process.exit(0);
}

for (const k of ["checkout", "studioProVersion", "mcpPort"]) {
  if (!project[k]) { console.error(`REFUSED: .claude/mendix-project.json has no ${k}`); process.exit(1); }
}
const num = (v, d) => { const n = Number(v ?? d); if (!Number.isInteger(n) || n < 1024 || n > 65535) { console.error(`REFUSED: ${v} isn't a port`); process.exit(1); } return n; };
const prev = project.autonomous ?? {};
// the app id and the two ports, clear of each other, MCP's and the other workspaces' (setup-ids.mjs)
const given = { app: opt("app"), modelPort: opt("model-port") === undefined ? undefined : num(opt("model-port")), reviewPort: opt("review-port") === undefined ? undefined : num(opt("review-port")) };
// held from the pick until this workspace is listed, so setups running at once can't take the same port
const lock = lockMachine();
process.on("exit", () => lock.release());
// the lock's time is kept fresh through the long steps (each workspace read, each list entry pruned), so one over a
// minute old is almost always a setup that died (unless a single step, such as one hung share, took over a minute)
const picked = pickIds({ ws, project, prev, given, tick: lock.refresh });
lock.refresh();
if (lock.why) picked.warn.push(`setup ran without the machine's setup lock (${lock.why}), so another setup running at the same moment could have picked the same port; the workspace doctor would show it`);
// the machine's setup lock folder may already be made, so the promise is about the workspace only
if (picked.refuse.length) { console.error(picked.refuse.map((x) => `REFUSED: ${x}`).join("\n") + "\nnothing in the workspace was changed"); process.exit(1); }
// every key it doesn't set itself (reviewLink, runConfiguration, …) is kept as it was (SPB-195)
project.autonomous = {
  ...prev,
  app: picked.ids.app,
  reviewPort: picked.ids.reviewPort,
  modelPort: picked.ids.modelPort,
  studioProArgs: opt("studio-pro-args")?.split(/\s+/).filter(Boolean) ?? prev.studioProArgs ?? ["--enable-automation-mode"],
  commitVia: opt("commit-via") ?? prev.commitVia ?? "git",
  loadPlugin: args.includes("--load-plugin") ? true : args.includes("--no-load-plugin") ? false : prev.loadPlugin ?? false,
};
// a kept reviewLink names the review page's address (config.mjs prefers it): when the review port moves, one naming the
// old port would send every link to the old page, so it is dropped (the default link names the new port) and said;
// one naming another port (a forward, a proxy) is kept, with a note to check it
if (typeof prev.reviewLink === "string" && prev.reviewPort !== undefined && Number(prev.reviewPort) !== project.autonomous.reviewPort) {
  let linkPort = null;
  // a link written without a scheme ("localhost:8810") is read as http
  const link = /^[a-z][a-z0-9+.-]*:\/\//i.test(prev.reviewLink.trim()) ? prev.reviewLink.trim() : `http://${prev.reviewLink.trim()}`;
  try { const u = new URL(link); linkPort = u.port ? Number(u.port) : null; } catch {}
  if (linkPort === Number(prev.reviewPort)) {
    delete project.autonomous.reviewLink;
    picked.warn.push(`autonomous.reviewLink ${prev.reviewLink} named the old review port ${prev.reviewPort}, so it is removed: links now go to http://127.0.0.1:${project.autonomous.reviewPort}; set reviewLink again if the page is reached another way`);
  } else {
    picked.warn.push(`the review port moved from ${prev.reviewPort} to ${project.autonomous.reviewPort}; autonomous.reviewLink ${prev.reviewLink} is kept: check it still reaches the review page`);
  }
}
if (!["git", "studio-pro"].includes(project.autonomous.commitVia)) { console.error(`REFUSED: --commit-via is git or studio-pro, not ${project.autonomous.commitVia}`); process.exit(1); }
writeJson(projectFile, project);
done.push(`.claude/mendix-project.json: autonomous ${JSON.stringify(project.autonomous)}`);
const unlisted = listWorkspace(ws);
if (unlisted) picked.warn.push(`this workspace couldn't be listed on this machine (${unlisted}), so one set up in another folder won't see its ports`);
// entries for folders that are gone, only while holding the lock (SPB-196); one on a missing drive or share stays
if (!lock.why) {
  lock.refresh();
  const pruned = pruneWorkspaces(undefined, { tick: lock.refresh });
  if (pruned.length) done.push(`this machine's workspace list: ${pruned.length} entr${pruned.length === 1 ? "y" : "ies"} for folders that are gone removed (${pruned.slice(0, 5).join(", ")}${pruned.length > 5 ? ", …" : ""})`);
}
lock.release();

settings.enabledMcpjsonServers = [...new Set([...(settings.enabledMcpjsonServers ?? []), "mendix"])];
writeJson(settingsFile, settings);
done.push(".claude/settings.json: the mendix MCP server pre-approved");

fs.mkdirSync(path.join(ws, "work", "tickets"), { recursive: true });
done.push("work/tickets/: each ticket's text goes here as <id>.md");

const left = [];
const gitignore = path.join(ws, ".gitignore");
if (!fs.existsSync(gitignore) || !/^\/?\.claude\/state\/?$/m.test(fs.readFileSync(gitignore, "utf8"))) {
  left.push(".gitignore doesn't list .claude/state/: add it, or the workspace backup sweeps up run records and review pages");
}
if (!fs.existsSync(path.join(ws, ".mcp.json"))) left.push(".mcp.json is missing: add the mendix server on the mcpPort");
if (!fs.existsSync(path.join(ws, project.checkout))) left.push(`the checkout ${project.checkout} isn't there`);

console.log(["autonomous mode on:", ...done.map((d) => `  ${d}`), ...(picked.warn.length ? ["notes:", ...picked.warn.map((w) => `  ${w}`)] : []), ...(left.length ? ["left for a person:", ...left.map((l) => `  ${l}`)] : [])].join("\n"));
