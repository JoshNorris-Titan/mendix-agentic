// The session-start version check (hooks/suite-version.mjs) and the upgrade (skills/upgrade-suite).
// A local git repo stands in for GitHub (MENDIX_AGENTIC_REPO), a temp folder for ~/.claude
// (CLAUDE_CONFIG_DIR), and a small script for the `claude` command (MENDIX_AGENTIC_CLAUDE).
// The shared set-up is in suite-version-helpers.mjs; SPB-254's review fixes are tested in suite-version-review.test.mjs.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { headlines, newsLine, sectionsBetween } from "../hooks/suite-release.mjs";
import { git, setup, hook, upgrade } from "./suite-version-helpers.mjs";

test("a project behind the newest release is told so, with what the newer release brings", () => {
  const w = setup();
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /this project is on 1\.0\.0; 1\.1\.0 is out/);
    // SPB-116: the version is named once, and a headline drops the colon that ended it
    assert.match(out.systemMessage, /New in 1\.1\.0: Projects hear when they are behind; The upgrade is one step\. To move up/);
    assert.equal(out.systemMessage.match(/1\.1\.0/g).length, 2, out.systemMessage);
    assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
    assert.match(out.hookSpecificOutput.additionalContext, /## 1\.1\.0 \(2026-11-04\)/);
    assert.doesNotMatch(out.hookSpecificOutput.additionalContext, /Old news/);
    assert.match(out.hookSpecificOutput.additionalContext, /Don't upgrade unless he asks/);
  } finally { w.done(); }
});

test("SPB-116: the news names each version once, drops a bold lead's colon, and never puts a version before 'and N more'", () => {
  const log =
    "## 1.2.0 (x)\n\n- **Projects stay on their version.** a\n- **Upgrading is one step:** b\n" +
    "- **What a project must do:** c\n- **A fourth.** d\n- **A fifth.** e\n\n" +
    "## 1.1.1 (y)\n\n- A plain bullet that runs on: and on. Second.\n\n## 1.1.0 (z)\n\n- **Old.** o\n";
  const line = newsLine(sectionsBetween(log, "1.1.0", "1.2.0"));
  assert.equal(line,
    "New in 1.2.0: Projects stay on their version; Upgrading is one step; What a project must do; and 2 more. " +
    "In 1.1.1: A plain bullet that runs on.");
  assert.doesNotMatch(line, /:;|\d: and \d+ more/);
  assert.deepEqual(headlines("- **Lead:** x\n- **Lead.** y\n"), ["Lead", "Lead"]);
  // review: an abbreviation keeps its period, "?" and "!" stay, and nothing gets a period after them
  assert.deepEqual(
    headlines("- **Pages, flows, etc.** x\n- **Why upgrade?** y\n- **Done!** z\n- Use one, e.g. the starter. More.\n- **Wait...** w\n"),
    ["Pages, flows, etc.", "Why upgrade?", "Done!", "Use one, e.g. the starter", "Wait..."]);
  assert.equal(newsLine([{ version: "1.3.0", body: "- **Plain.** a\n- **Why upgrade?** y\n" }]), "New in 1.3.0: Plain; Why upgrade?");
  assert.equal(newsLine([{ version: "1.3.0", body: "- **Done!** a\n" }]), "New in 1.3.0: Done!");
  assert.equal(newsLine([{ version: "1.3.0", body: "- **Pages, flows, etc.** a\n" }]), "New in 1.3.0: Pages, flows, etc.");
  assert.equal(newsLine([]), "");
  const many = [5, 4, 3, 2, 1].map((n) => ({ version: `1.${n}.0`, body: "- **X.** y" }));
  assert.equal(newsLine(many), "New in 1.5.0: X. In 1.4.0: X. In 1.3.0: X. And 2 earlier releases.");
});

test("a project on the newest release hears nothing", () => {
  const w = setup({ installed: "1.1.0", recorded: "1.1.0" });
  try { assert.equal(hook(w), null); } finally { w.done(); }
});

test("a test copy running the repository's files hears nothing", () => {
  const w = setup({ inCache: false });
  try { assert.equal(hook(w), null); } finally { w.done(); }
});

test("an unreachable repository is silent, not an error", () => {
  const w = setup();
  try {
    w.env.MENDIX_AGENTIC_REPO = path.join(w.tmp, "no-such-repo");
    assert.equal(hook(w), null);
  } finally { w.done(); }
});

test("the newest release is remembered between session starts", () => {
  const w = setup();
  try {
    assert.match(hook(w).systemMessage, /1\.1\.0 is out/);
    git(w.remote, "tag", "mendix-agentic--v1.2.0");
    assert.match(hook(w, { refreshFirst: false }).systemMessage, /1\.1\.0 is out/);
  } finally { w.done(); }
});

test("with nothing remembered, a session start says nothing and refreshes in the background", async () => {
  const w = setup();
  try {
    assert.equal(hook(w, { refreshFirst: false }), null);
    const log = path.join(w.tmp, "data", "mendix-agentic--v1.1.0-changelog.md");
    for (let i = 0; i < 100 && !fs.existsSync(log); i++) await new Promise((r) => setTimeout(r, 200));
    const cache = JSON.parse(fs.readFileSync(path.join(w.tmp, "data", "mendix-agentic-newest-release.json"), "utf8"));
    assert.equal(cache.release.version, "1.1.0");
    assert.match(hook(w, { refreshFirst: false }).systemMessage, /1\.1\.0 is out\. New in 1\.1\.0: Projects hear/);
  } finally { w.done(); }
});

test("a recorded version that isn't the loaded one is pointed out", () => {
  const w = setup({ installed: "1.1.0", recorded: "1.0.0" });
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /records suite 1\.0\.0 .* but 1\.1\.0 is loaded/);
    assert.doesNotMatch(out.systemMessage, /is out/);
  } finally { w.done(); }
});

test("--check says what an upgrade would do and changes nothing", () => {
  const w = setup({ recorded: "1.0.0" });
  try {
    const r = upgrade(w, "--check");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Installed: mendix-agentic 1\.0\.0\. Recorded: 1\.0\.0\. Newest release: 1\.1\.0\./);
    assert.match(r.stdout, /Projects hear when they are behind/);
    assert.equal(w.calls(), "");
    assert.equal(w.projectFile().suite, "1.0.0");
  } finally { w.done(); }
});

test("upgrade updates the install, records the version and shows what it brings", () => {
  const w = setup({ starter: true });
  try {
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(w.calls(), [
      "plugin marketplace update mendix-agentic",
      "plugin update mendix-agentic@mendix-agentic --scope project",
      "plugin update mendix-starter@mendix-agentic --scope project",
      "",
    ].join("\n"));
    const pj = w.projectFile();
    assert.equal(pj.suite, "1.1.0");
    assert.equal(pj._comment, "keep me");
    assert.match(r.stdout, /Upgraded mendix-agentic 1\.0\.0 -> 1\.1\.0 \(and mendix-starter\)/);
    assert.match(r.stdout, /## 1\.1\.0 \(2026-11-04\)/);
    assert.doesNotMatch(r.stdout, /Old news/);
  } finally { w.done(); }
});

test("upgrade refuses when the install didn't move, and records nothing", () => {
  const w = setup({ recorded: "1.0.0" });
  try {
    w.env.FAKE_TO = "";
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /installed at 1\.0\.0, not 1\.1\.0/);
    assert.equal(w.projectFile().suite, "1.0.0");
  } finally { w.done(); }
});

test("upgrade refuses a test copy that loads the suite from a folder", () => {
  const w = setup({ source: { source: "directory", path: "C:/x/mendix-agentic" } });
  try {
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /nothing to upgrade/);
    assert.equal(w.calls(), "");
  } finally { w.done(); }
});

test("a project still declaring a laptop-folder marketplace is told to switch, not to upgrade", () => {
  const w = setup({ source: { source: "directory", path: "C:/x/mendix-agentic" } });
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /declares the suite's marketplace as C:\/x\/mendix-agentic, not the GitHub release branch/);
    assert.doesNotMatch(out.systemMessage, /is out/);
  } finally { w.done(); }
});

test("a project that doesn't declare the marketplace hears nothing", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.proj, ".claude", "settings.json"), "{}");
    assert.equal(hook(w), null);
  } finally { w.done(); }
});

test("an unreachable repository is remembered, so the next start doesn't wait on it", () => {
  const w = setup();
  try {
    w.env.MENDIX_AGENTIC_REPO = path.join(w.tmp, "no-such-repo");
    assert.equal(hook(w), null);
    const cache = JSON.parse(fs.readFileSync(path.join(w.tmp, "data", "mendix-agentic-newest-release.json"), "utf8"));
    assert.equal(cache.release, null);
  } finally { w.done(); }
});

test("the version is recorded in a one-line project file too, at the top level", () => {
  const w = setup();
  try {
    fs.writeFileSync(path.join(w.proj, ".claude", "mendix-project.json"), '{"name":"x","tests":{"suite":"Core"}}');
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    const pj = w.projectFile();
    assert.equal(pj.suite, "1.1.0");
    assert.equal(pj.tests.suite, "Core");
  } finally { w.done(); }
});

test("only the project-scope install counts", () => {
  const w = setup();
  try {
    const f = path.join(w.env.CLAUDE_CONFIG_DIR, "plugins", "installed_plugins.json");
    const j = JSON.parse(fs.readFileSync(f, "utf8"));
    j.plugins["mendix-agentic@mendix-agentic"].unshift({ scope: "local", projectPath: w.proj, version: "0.9.0" });
    fs.writeFileSync(f, JSON.stringify(j));
    const r = upgrade(w, "--check");
    assert.match(r.stdout, /Installed: mendix-agentic 1\.0\.0\./);
  } finally { w.done(); }
});

test("a project already on the newest release just gets it recorded", () => {
  const w = setup({ installed: "1.1.0" });
  try {
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /already on the newest release, 1\.1\.0/);
    assert.equal(w.projectFile().suite, "1.1.0");
    assert.equal(w.calls(), "");
  } finally { w.done(); }
});

// SPB-283, SPB-286: the upgrade delivers the suite's ask rules for the git commands that throw away uncommitted work,
// and moves a project off 2.1.0's deny rules.
const settingsOf = (w) => JSON.parse(fs.readFileSync(path.join(w.proj, ".claude", "settings.json"), "utf8").replace(/^﻿/, ""));

test("SPB-286: the upgrade adds the twelve ask rules after what the project already asks for, and keeps everything else", async () => {
  const { ASK_RULES } = await import("../lib/git-ask.mjs");
  const w = setup();
  try {
    const file = path.join(w.proj, ".claude", "settings.json");
    const before = settingsOf(w);
    before.permissions = { allow: ["Bash(npm *)"], ask: ["Bash(git push:*)", "Bash(git reset:*)"], deny: ["Bash(git push --force:*)"], defaultMode: "acceptEdits" };
    before.env = { A: "1" };
    fs.writeFileSync(file, JSON.stringify(before, null, 4).replace(/\n/g, "\r\n") + "\r\n");
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Git ask rules: added 11 to \.claude\/settings\.json \(permissions\.ask; commit that file\)/);
    assert.doesNotMatch(r.stdout, /permissions\.deny/, "nothing of the suite's was in deny");
    const after = settingsOf(w);
    assert.deepEqual(after.permissions.ask, ["Bash(git push:*)", "Bash(git reset:*)", ...ASK_RULES.filter((x) => x !== "Bash(git reset:*)")]);
    assert.deepEqual(after.permissions.deny, ["Bash(git push --force:*)"]);
    assert.deepEqual(after.permissions.allow, ["Bash(npm *)"]);
    assert.equal(after.permissions.defaultMode, "acceptEdits");
    assert.deepEqual(after.env, { A: "1" });
    assert.deepEqual(after.extraKnownMarketplaces, before.extraKnownMarketplaces);
    const text = fs.readFileSync(file, "utf8");
    assert.match(text, /^\{\r\n {4}"/, "the file's own indent and line endings are kept");
    assert.doesNotMatch(text.replace(/\r\n/g, ""), /\n/);
  } finally { w.done(); }
});

test("SPB-286: a 2.1.0 project is moved over: exactly the suite's twelve leave permissions.deny for permissions.ask, every other deny entry stays", async () => {
  const { ASK_RULES } = await import("../lib/git-ask.mjs");
  const w = setup({ installed: "1.1.0" });
  try {
    const file = path.join(w.proj, ".claude", "settings.json");
    const before = settingsOf(w);
    // as 2.1.0 left it: the project's own deny entries around the suite's twelve, a look-alike that isn't the suite's
    // (different case, different spacing, a narrower command), and a non-string entry
    const own = ["Bash(git push --force:*)", "Read(.env)", "bash(git reset:*)", "Bash(git reset --hard:*)", "Bash(git  switch:*)", 7];
    before.permissions = { allow: ["Bash", "PowerShell"], deny: [own[0], ...ASK_RULES.slice(0, 6), own[1], own[2], ...ASK_RULES.slice(6), own[3], own[4], own[5], "Bash(git stash:*)"] };
    fs.writeFileSync(file, JSON.stringify(before, null, 2));
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Git ask rules: took 12 of the suite's git rules out of \.claude\/settings\.json's permissions\.deny, so they can be approved at the prompt \(no other deny entry was touched\): Bash\(git reset:\*\), PowerShell\(git reset:\*\),.*PowerShell\(git switch:\*\)\./);
    assert.match(r.stdout, /Git ask rules: added 12 to \.claude\/settings\.json \(permissions\.ask; commit that file\)/);
    const after = settingsOf(w);
    assert.deepEqual(after.permissions.deny, own, "only the suite's twelve (and a duplicate of one) are taken out, the rest in order");
    assert.deepEqual(after.permissions.ask, ASK_RULES);
    assert.deepEqual(after.permissions.allow, ["Bash", "PowerShell"]);
    assert.deepEqual(after.extraKnownMarketplaces, before.extraKnownMarketplaces);
    // idempotent: the second run changes nothing, byte for byte
    const once = fs.readFileSync(file, "utf8");
    const again = upgrade(w);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /Git ask rules: \.claude\/settings\.json already asks for all 12, and denies none of them\./);
    assert.equal(fs.readFileSync(file, "utf8"), once);
  } finally { w.done(); }
});

test("SPB-286: a deny list left with nothing but the suite's rules stays as an empty list; ask rules already there are kept", async () => {
  const { ASK_RULES, moveGitRulesToAsk } = await import("../lib/git-ask.mjs");
  const w = setup();
  try {
    const file = path.join(w.proj, ".claude", "settings.json");
    fs.writeFileSync(file, JSON.stringify({ permissions: { ask: ["Bash(git push:*)", ...ASK_RULES.slice(0, 4)], deny: ASK_RULES } }));
    const dry = moveGitRulesToAsk(w.proj, { dryRun: true });
    assert.deepEqual(dry.removed, ASK_RULES);
    assert.deepEqual(dry.added, ASK_RULES.slice(4));
    assert.deepEqual(settingsOf(w).permissions.deny, ASK_RULES, "a dry run writes nothing");
    const r = moveGitRulesToAsk(w.proj);
    assert.equal(r.error, undefined);
    assert.deepEqual(settingsOf(w), { permissions: { ask: ["Bash(git push:*)", ...ASK_RULES], deny: [] } });
    assert.deepEqual(moveGitRulesToAsk(w.proj), { file, added: [], removed: [] });
  } finally { w.done(); }
});

test("SPB-286: the ask rules are idempotent, and a project already on the newest release gets them too", async () => {
  const { ASK_RULES } = await import("../lib/git-ask.mjs");
  const w = setup({ installed: "1.1.0" });
  try {
    let r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /already on the newest release, 1\.1\.0/);
    assert.match(r.stdout, /Git ask rules: added 12/);
    assert.deepEqual(settingsOf(w).permissions.ask, ASK_RULES);
    assert.equal(settingsOf(w).permissions.deny, undefined, "no deny list is made");
    const file = path.join(w.proj, ".claude", "settings.json");
    const once = fs.readFileSync(file, "utf8");
    r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Git ask rules: \.claude\/settings\.json already asks for all 12, and denies none of them\./);
    assert.equal(fs.readFileSync(file, "utf8"), once, "a second run leaves the file byte for byte");
  } finally { w.done(); }
});

test("SPB-286: --check says which rules an upgrade would move and add, and writes nothing", async () => {
  const { ASK_RULES } = await import("../lib/git-ask.mjs");
  const w = setup({ recorded: "1.0.0" });
  try {
    const file = path.join(w.proj, ".claude", "settings.json");
    let r = upgrade(w, "--check");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Git ask rules: would add 12 to \.claude\/settings\.json \(permissions\.ask\): Bash\(git reset:\*\), PowerShell\(git reset:\*\)/);
    const s = settingsOf(w);
    s.permissions = { deny: ["Read(.env)", ...ASK_RULES] };
    fs.writeFileSync(file, JSON.stringify(s));
    const before = fs.readFileSync(file, "utf8");
    r = upgrade(w, "--check");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Git ask rules: would take 12 of the suite's git rules out of .*permissions\.deny.*\(no other deny entry would be touched\)/);
    assert.match(r.stdout, /Git ask rules: would add 12/);
    assert.equal(fs.readFileSync(file, "utf8"), before);
  } finally { w.done(); }
});

test("SPB-286: a permissions.ask or permissions.deny that isn't a list is refused before any claude step, and nothing changes", () => {
  for (const key of ["deny", "ask"]) {
    const w = setup({ recorded: "1.0.0" });
    try {
      const file = path.join(w.proj, ".claude", "settings.json");
      const s = settingsOf(w);
      s.permissions = { [key]: "Bash(git push:*)" };
      fs.writeFileSync(file, JSON.stringify(s, null, 2));
      const before = fs.readFileSync(file, "utf8");
      const r = upgrade(w);
      assert.equal(r.status, 2);
      assert.match(r.stderr, new RegExp(`REFUSED: the git ask rules couldn't be written: \\.claude/settings\\.json "permissions\\.${key}" isn't a list\\..*Nothing changed\\.`));
      assert.equal(w.calls(), "");
      assert.equal(w.projectFile().suite, "1.0.0");
      assert.equal(fs.readFileSync(file, "utf8"), before);
      // --check only says it can't check
      const c = upgrade(w, "--check");
      assert.equal(c.status, 0, c.stderr);
      assert.match(c.stdout, new RegExp(`Git ask rules: can't be checked: \\.claude/settings\\.json "permissions\\.${key}" isn't a list`));
    } finally { w.done(); }
  }
});

test("SPB-283/286: a test copy loading the suite from a folder still gets the ask rules moved; only its install is refused", async () => {
  const { ASK_RULES } = await import("../lib/git-ask.mjs");
  const w = setup({ source: { source: "directory", path: "C:/x/mendix-agentic" } });
  try {
    const file = path.join(w.proj, ".claude", "settings.json");
    const s = settingsOf(w);
    s.permissions = { deny: [...ASK_RULES, "Read(.env)"] };
    fs.writeFileSync(file, JSON.stringify(s));
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stdout, /Git ask rules: took 12/);
    assert.match(r.stdout, /Git ask rules: added 12/);
    assert.match(r.stderr, /nothing to upgrade\. Only the git ask rules above were changed in \.claude\/settings\.json; the install was not changed\./);
    assert.deepEqual(settingsOf(w).permissions, { deny: ["Read(.env)"], ask: ASK_RULES });
    assert.equal(w.calls(), "");
    // run again: nothing left to do, and the refusal says nothing changed
    const again = upgrade(w);
    assert.match(again.stdout, /already asks for all 12, and denies none of them/);
    assert.match(again.stderr, /nothing to upgrade\. Nothing changed\./);
    // a copy that declares no marketplace at all (run with --plugin-dir) gets them too
    fs.writeFileSync(file, "{}");
    const bare = upgrade(w);
    assert.equal(bare.status, 2);
    assert.match(bare.stderr, /doesn't declare the mendix-agentic marketplace.*Only the git ask rules above were changed/);
    assert.deepEqual(settingsOf(w).permissions.ask, ASK_RULES);
  } finally { w.done(); }
});

test("SPB-283/286: a project with no .claude/mendix-project.json yet still gets the ask rules, upgrading or already newest", async () => {
  const { ASK_RULES } = await import("../lib/git-ask.mjs");
  for (const installed of ["1.0.0", "1.1.0"]) {
    const w = setup({ installed });
    try {
      fs.rmSync(w.pjFile);
      const r = upgrade(w);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /Git ask rules: added 12/, installed);
      assert.deepEqual(settingsOf(w).permissions.ask, ASK_RULES);
      assert.equal(w.projectFile().suite, "1.1.0");
    } finally { w.done(); }
  }
});

test("SPB-283/286: a claude step that fails after the rules were written says the rules were changed", () => {
  const w = setup({ recorded: "1.0.0" });
  try {
    w.env.FAKE_FAIL = "marketplace";
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /failed:[\s\S]*unchanged\. The git ask rules above were changed in \.claude\/settings\.json\./);
    w.env.FAKE_FAIL = "";
    w.env.FAKE_TO = "";
    const again = upgrade(w);
    assert.equal(again.status, 2);
    assert.match(again.stderr, /not 1\.1\.0\. Is the release branch on GitHub at mendix-agentic--v1\.1\.0\?$/m, "nothing changed this time, so no note");
  } finally { w.done(); }
});

test("SPB-283/286: an empty or blank .claude/settings.json takes the rules as if it were {}", async () => {
  const { ASK_RULES, moveGitRulesToAsk } = await import("../lib/git-ask.mjs");
  const w = setup();
  try {
    const file = path.join(w.proj, ".claude", "settings.json");
    for (const text of ["", "  \r\n", "\uFEFF"]) {
      fs.writeFileSync(file, text);
      const r = moveGitRulesToAsk(w.proj);
      assert.equal(r.error, undefined, JSON.stringify(text));
      assert.deepEqual(r.added, ASK_RULES);
      assert.deepEqual(r.removed, []);
      assert.deepEqual(settingsOf(w), { permissions: { ask: ASK_RULES } });
    }
  } finally { w.done(); }
});
