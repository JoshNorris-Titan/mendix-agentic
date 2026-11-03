// SessionStart: tells the session, and Josh, when this project is behind the newest suite release
// and what the newer releases bring. Never upgrades anything: that's the upgrade-suite skill.
//
// Never waits on GitHub. It reports what the last refresh remembered and, when that is stale,
// starts a background refresh for the next session start (suite-release.mjs). So a release is
// announced at the first start after a check has seen it, usually within about an hour.
//
// Quiet when the project doesn't declare the suite's marketplace (a test copy on --plugin-dir, or
// a project that doesn't use the suite), when the suite isn't an installed copy, when the project
// is on the newest release, and when GitHub couldn't be read. A project that still declares a
// laptop-folder marketplace is told to switch, not to upgrade. Also says so when the project's
// recorded version (.claude/mendix-project.json "suite") isn't the one loaded, which is what a
// project looks like between an upgrade and its next reload.
import { readEvent, projectDir, loadProject, reply } from "./lib.mjs";
import {
  isInstalledCopy, runningVersion, declaredSource, cachedRelease, cachedChangelog, refreshInBackground,
  sectionsBetween, headlines, compareVersions,
} from "./suite-release.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const source = declaredSource(dir);
if (!source) process.exit(0);

function say(notes, context) {
  reply({ systemMessage: notes.join("\n"), hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context.join("\n\n") } });
  process.exit(0);
}

if (source.source !== "github") {
  const line = `mendix-agentic: this project declares the suite's marketplace as ${source.path || source.url || source.source}, not the GitHub release branch, so it can't be upgraded. Switch it as the suite's README says (Versions and upgrades).`;
  say([line], [line]);
}

let running;
try {
  if (!isInstalledCopy()) process.exit(0);
  running = runningVersion();
} catch {
  process.exit(0);
}

const project = loadProject(dir);
const recorded = project && typeof project.suite === "string" ? project.suite : null;
const notes = [];
const context = [];

if (recorded && compareVersions(recorded, running) !== 0) {
  const line = `mendix-agentic: this project records suite ${recorded} in .claude/mendix-project.json, but ${running} is loaded. Run /reload-plugins; if it persists, run the mendix-agentic:upgrade-suite skill.`;
  notes.push(line);
  context.push(line);
}

const { release: newest, stale } = cachedRelease();
if (stale) refreshInBackground();
if (newest && compareVersions(newest.version, running) > 0) {
  const changelog = cachedChangelog(newest.tag);
  const sections = changelog ? sectionsBetween(changelog, running, newest.version) : [];
  const brings = sections.flatMap((s) => headlines(s.body, 3).map((h) => `${s.version}: ${h}`));
  notes.push(
    `mendix-agentic: this project is on ${running}; ${newest.version} is out.` +
    (brings.length ? ` New: ${brings.slice(0, 6).join("; ")}.` : "") +
    " To move up, ask Claude to upgrade the suite.",
  );
  let full = sections.map((s) => `## ${s.heading}\n${s.body}`).join("\n\n");
  if (full.length > 4000) full = full.slice(0, 4000) + "\n[...cut; the full changelog is in the release]";
  context.push(
    `This project runs mendix-agentic ${running}; the newest release is ${newest.version}. ` +
    "Mention it to Josh at a natural point. Don't upgrade unless he asks; when he does, run the mendix-agentic:upgrade-suite skill." +
    (full ? `\n\nWhat the newer releases bring:\n\n${full}` : ""),
  );
}

if (notes.length) say(notes, context);
process.exit(0);
