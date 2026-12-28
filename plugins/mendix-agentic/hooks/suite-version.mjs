// SessionStart: tells the session, and Josh, when this project is behind the newest suite release
// and what the newer releases bring. Never upgrades anything: that's the upgrade-suite skill.
//
// Never waits on GitHub. It reports what the last refresh remembered and, when that is stale,
// starts a background refresh for the next session start (suite-release.mjs). So a release is
// announced at the first start after a check has seen it, usually within about an hour.
//
// Quiet when the project doesn't declare the suite's marketplace (a test copy on --plugin-dir, or
// a project that doesn't use the suite), when the suite isn't an installed copy, when the project
// is on the newest release (and its starter, if it has one: the upgrade moves both, so a starter that is
// behind is named only when the suite isn't), and when GitHub couldn't be read. A project that still declares a
// laptop-folder marketplace is told to switch, not to upgrade. Also says so when the project's
// recorded version (.claude/mendix-project.json "suite") isn't the one loaded, which is what a
// project looks like between an upgrade and its next reload, and when the recorded value isn't a
// version at all, which only the upgrade can fix.
//
// Any failure is silent: a version notice must never get in the way of a session start.
import { readEvent, projectDir, loadProject, reply } from "./lib.mjs";
import {
  SUITE, STARTER, isInstalledCopy, installedIn, isBehind, runningVersion, declaredSource, describeSource, cachedRelease, cachedChangelog,
  refreshInBackground, sectionsBetween, newsLine, compareVersions, isStrictVersion, plainVersion,
} from "./suite-release.mjs";

function say(notes, context) {
  reply({ systemMessage: notes.join("\n"), hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context.join("\n\n") } });
  process.exit(0);
}

function main() {
  const event = readEvent();
  if (!event) return;
  const dir = projectDir(event);
  const source = declaredSource(dir);
  if (!source) return;

  if (source.source !== "github") {
    const line = `${SUITE}: this project declares the suite's marketplace as ${describeSource(source)}, not the GitHub release branch, so it can't be upgraded. Switch it as the suite's README says (Versions and upgrades).`;
    say([line], [line]);
  }

  if (!isInstalledCopy()) return;
  const running = plainVersion(runningVersion());

  const project = loadProject(dir);
  const recorded = project && typeof project.suite === "string" ? plainVersion(project.suite) : null;   // copied from Claude Code's list with a commit on it, it is still that release
  const notes = [];
  const context = [];

  if (recorded && !isStrictVersion(recorded)) {
    // a reload can't fix a value that isn't an X.Y.Z version; the upgrade records the right one
    const line = `${SUITE}: this project records suite ${JSON.stringify(recorded)} in .claude/mendix-project.json, which isn't a version (${running} is loaded). Run the ${SUITE}:upgrade-suite skill to record the right one.`;
    notes.push(line);
    context.push(line);
  } else if (recorded && compareVersions(recorded, running) !== 0) {
    const line = `${SUITE}: this project records suite ${recorded} in .claude/mendix-project.json, but ${running} is loaded. Run /reload-plugins; if it persists, run the ${SUITE}:upgrade-suite skill.`;
    notes.push(line);
    context.push(line);
  }

  // The release part can't take the reload notice down with it (an unusable data folder).
  try { releaseNotice(dir, running, notes, context); } catch { /* the notices so far still print */ }
  if (notes.length) say(notes, context);
}

function releaseNotice(dir, running, notes, context) {
  const { release: newest, starter, stale } = cachedRelease();
  if (stale) refreshInBackground();
  if (newest && (compareVersions(newest.version, running) > 0 || (compareVersions(newest.version, running) === 0 && !isStrictVersion(running)))) {   // or a pre-release of it
    const changelog = cachedChangelog(newest.tag);
    const sections = changelog ? sectionsBetween(changelog, running, newest.version) : [];
    const brings = newsLine(sections);
    notes.push(
      `${SUITE}: this project is on ${running}; ${newest.version} is out.` +
      (brings ? ` ${brings}` : "") +
      " To move up, ask Claude to upgrade the suite.",
    );
    let full = sections.map((s) => `## ${s.heading}\n${s.body}`).join("\n\n");
    if (full.length > 4000) full = full.slice(0, 4000) + "\n[...cut; the full changelog is in the release]";
    context.push(
      `This project runs ${SUITE} ${running}; the newest release is ${newest.version}. ` +
      `Mention it to Josh at a natural point. Don't upgrade unless he asks; when he does, run the ${SUITE}:upgrade-suite skill.` +
      (full ? `\n\nWhat the newer releases bring:\n\n${full}` : ""),
    );
    return;
  }
  const mine = newest && starter && installedIn(dir, STARTER);
  if (mine && isBehind(mine.version, starter.version)) {
    const line = `${STARTER}: this project is on ${mine.version || "an unknown version"}; ${starter.version} is out. ${SUITE} itself is on the newest release.`;
    notes.push(`${line} To move the starter up, ask Claude to upgrade the suite.`);
    context.push(`${line} Mention it to Josh at a natural point. Don't upgrade unless he asks; when he does, run the ${SUITE}:upgrade-suite skill, which moves the starter too.`);
  }
}

try { main(); } catch { /* silent: see the header */ }
process.exit(0);
