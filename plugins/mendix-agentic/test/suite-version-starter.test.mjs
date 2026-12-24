// SPB-274: with the starter installed too, Claude Code picks the suite by its release tag and records its version with the
// commit's first 12 characters on it (1.1.0-01b9fe79e66d). The upgrade and the session start read that as the plain version.
// The set-up is suite-version-helpers.mjs's (a local repository for GitHub, a stand-in for `claude`).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { plainVersion } from "../hooks/suite-release.mjs";
import { git, setup, hook, upgrade } from "./suite-version-helpers.mjs";

const at = (v) => `${v}-01b9fe79e66d`;
const versions = (w) => Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(path.join(w.env.CLAUDE_CONFIG_DIR, "plugins", "installed_plugins.json"), "utf8")).plugins).map(([k, [e]]) => [k.split("@")[0], e.version]));
const within = (o, f) => { const w = setup(o); try { f(w); } finally { w.done(); } };

test("only a release's own commit is taken off a version, never a pre-release", () => {
  assert.equal(plainVersion("3.0.0-01b9fe79e66d"), "3.0.0");
  assert.equal(plainVersion("3.10.2-012345678901"), "3.10.2");
  for (const v of ["3.0.0", "3.0.0-beta", "3.0.0-beta.1", "3.0.0-rc1", "3.0.0-01b9fe7", "3.0.0-01B9FE79E66D", "3.0.0-01b9fe79e66d0", "3.0.0+01b9fe79e66d", "3.0-01b9fe79e66d", "", null, undefined, 7]) assert.equal(plainVersion(v), v);
});

test("an upgrade with the starter ends with both on the newest release and the plain version recorded", () => {
  for (const installed of ["1.0.0", at("1.0.0")]) within({ installed, starter: true, recorded: "1.0.0" }, (w) => {
    w.env.FAKE_TO = at("1.1.0");
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Upgraded mendix-agentic 1\.0\.0 -> 1\.1\.0 \(and mendix-starter\)/);
    assert.deepEqual(versions(w), { "mendix-agentic": at("1.1.0"), "mendix-starter": "9.0.0" });
    assert.equal(w.projectFile().suite, "1.1.0");
    assert.doesNotMatch(r.stdout, /01b9fe79e66d/);
  });
});

test("a suite already on the newest release, with a commit on its version, isn't upgraded again; the plain version is recorded", () => {
  within({ installed: at("1.1.0"), starter: true, starterVersion: "9.0.0" }, (w) => {
    let r = upgrade(w, "--check");
    assert.match(r.stdout, /Installed: mendix-agentic 1\.1\.0, with mendix-starter 9\.0\.0\. Recorded: \(none\)\. Newest release: 1\.1\.0\.\nAlready on the newest release\./);
    r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(w.projectFile().suite, "1.1.0");
    assert.equal(w.calls(), "");
  });
});

test("a starter an earlier upgrade left behind is moved though the suite is current", () => {
  within({ installed: at("1.1.0"), starter: true, recorded: "1.0.0" }, (w) => {
    assert.match(upgrade(w, "--check").stdout, /An upgrade would move mendix-starter to 9\.0\.0\.\nmendix-agentic is already on the newest release\./);
    assert.equal(w.calls(), "");
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(w.calls(), "plugin marketplace update mendix-agentic\nplugin update mendix-starter@mendix-agentic --scope project\n");
    assert.match(r.stdout, /already on the newest release, 1\.1\.0\. Recorded it[^]*Upgraded mendix-starter 1\.0\.0 -> 9\.0\.0/);
    assert.equal(w.projectFile().suite, "1.1.0");
    assert.deepEqual(versions(w), { "mendix-agentic": at("1.1.0"), "mendix-starter": "9.0.0" });
  });
});

test("a starter that didn't move is refused by name, with the suite moved and recorded", () => {
  within({ starter: true }, (w) => {
    w.env.FAKE_TO = at("1.1.0"); w.env.FAKE_STARTER_TO = "";
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /mendix-agentic moved to 1\.1\.0 and is recorded, but mendix-starter is installed at 1\.0\.0, not 9\.0\.0/);
    assert.equal(w.projectFile().suite, "1.1.0");
  });
});

test("a pre-release of the newest version isn't taken for it, and isn't recorded", () => {
  within({ starter: true, recorded: "1.0.0" }, (w) => {
    w.env.FAKE_TO = "1.1.0-beta.1";
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /installed at 1\.1\.0-beta\.1, not 1\.1\.0/);
    assert.equal(w.projectFile().suite, "1.0.0");
  });
});

test("session start: a commit on the installed or recorded version makes the app neither behind nor different", () => {
  for (const [installed, recorded] of [[at("1.1.0"), "1.1.0"], ["1.1.0", at("1.1.0")], [at("1.1.0"), at("1.1.0")]]) within({ installed, recorded }, (w) => assert.equal(hook(w), null, `${installed}, recorded ${recorded}`));
  within({ installed: at("1.0.0"), recorded: "1.0.0" }, (w) => assert.match(hook(w).systemMessage, /this project is on 1\.0\.0; 1\.1\.0 is out/));
});

test("a starter whose releases can't be read isn't said to have moved or to be current; the run ends in REFUSED", () => {
  const noTags = (w) => git(w.remote, "tag", "-d", "mendix-starter--v9.0.0");
  within({ installed: at("1.1.0"), starter: true }, (w) => {
    noTags(w);
    for (const args of [["--check"], []]) {
      const r = upgrade(w, ...args);
      assert.equal(r.status, 2, args.join()); assert.match(r.stderr, /mendix-starter's newest release couldn't be read .*installed at 1\.0\.0\. Run the upgrade again/);
      assert.match(r.stdout, /mendix-agentic is already on the newest release/); assert.doesNotMatch(r.stdout, /Already on the newest release\./);
    }
    assert.equal(w.calls(), ""); assert.equal(w.projectFile().suite, "1.1.0");
  });
  for (const to of ["", "9.0.0"]) within({ starter: true }, (w) => {
    noTags(w); w.env.FAKE_TO = at("1.1.0"); w.env.FAKE_STARTER_TO = to;
    const r = upgrade(w);
    assert.equal(r.status, 2); assert.doesNotMatch(r.stdout, /Upgraded/);
    assert.match(r.stderr, new RegExp(`mendix-agentic moved to 1\\.1\\.0 and is recorded, but mendix-starter's newest release couldn't be read .*installed at ${to || "1.0.0"}\\.`));
    assert.equal(w.projectFile().suite, "1.1.0");
  });
});

test("a suite newer than the newest release stays and is recorded; the starter behind it is moved", () => {
  within({ installed: "1.2.0", starter: true }, (w) => {
    assert.match(upgrade(w, "--check").stdout, /move mendix-starter to 9\.0\.0\.\nmendix-agentic is newer than the newest release, 1\.1\.0\./);
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Upgraded mendix-starter 1\.0\.0 -> 9\.0\.0/);
    assert.deepEqual(versions(w), { "mendix-agentic": "1.2.0", "mendix-starter": "9.0.0" }); assert.equal(w.projectFile().suite, "1.2.0");
  });
});

test("a starter on a pre-release, an unreadable version or none is moved; one that lands on a pre-release or is gone isn't success", () => {
  for (const starterVersion of ["9.0.0-beta.1", "unknown", null]) within({ installed: at("1.1.0"), starter: true, starterVersion }, (w) => {
    assert.match(upgrade(w, "--check").stdout, /An upgrade would move mendix-starter to 9\.0\.0/);
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr); assert.equal(versions(w)["mendix-starter"], "9.0.0");
  });
  for (const [to, says] of [["9.0.0-rc.1", "9\\.0\\.0-rc\\.1"], ["GONE", "nothing"]]) within({ starter: true }, (w) => {
    w.env.FAKE_TO = at("1.1.0"); w.env.FAKE_STARTER_TO = to;
    const r = upgrade(w);
    assert.equal(r.status, 2); assert.doesNotMatch(r.stdout, /Upgraded/); assert.match(r.stderr, new RegExp(`mendix-starter is installed at ${says}, not 9\\.0\\.0`));
  });
});

test("a suite on a pre-release of the newest version is moved to the release", () => {
  within({ installed: "1.1.0-beta.1", recorded: "1.0.0" }, (w) => {
    assert.match(upgrade(w, "--check").stdout, /An upgrade would move it to 1\.1\.0\./);
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Upgraded mendix-agentic 1\.1\.0-beta\.1 -> 1\.1\.0/); assert.equal(w.projectFile().suite, "1.1.0");
  });
});

test("a starter already on its newest release isn't said to have moved with the suite", () => {
  within({ starter: true, starterVersion: "9.0.0" }, (w) => assert.match(upgrade(w).stdout, /Upgraded mendix-agentic 1\.0\.0 -> 1\.1\.0 for/));
});
