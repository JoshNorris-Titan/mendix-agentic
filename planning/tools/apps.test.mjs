// The plan's apps.json reader (apps.mjs). Reads temporary files only; opens nothing.
//   node --test planning/tools/apps.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expandHome, homeDir, loadApps, planToken, tokenAppFor } from "./apps.mjs";
import { tokenFileFor } from "../../plugins/mendix-agentic/lib/model-token.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "..", "..");

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), "spb-apps-")); }

test("SPB-090: planToken reads the suite's token file, named as open-app.ps1 names it", () => {
  const root = tmp();
  try {
    const local = path.join(root, "Local");
    const ws = path.join(root, "ws");
    fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ autonomous: { app: "real-app" } }));
    const config = path.join(root, "apps.json");
    fs.writeFileSync(config, JSON.stringify({ apps: { proof: { mpr: "x" }, real: { mpr: "y", workspace: ws }, bare: { mpr: "z", workspace: path.join(root, "none") } } }));
    fs.mkdirSync(path.join(local, "mendix-agentic"), { recursive: true });
    fs.writeFileSync(tokenFileFor("proof", local), "8799 tok-proof");
    fs.writeFileSync(tokenFileFor("real-app", local), "8895 tok-real\r\n");
    // an old spb-box copy is never read
    fs.mkdirSync(path.join(local, "spb-box"));
    fs.writeFileSync(path.join(local, "spb-box", "bare.model-token"), "1 old");
    assert.deepEqual(planToken("proof", { config, localAppData: local }), [8799, "tok-proof"]);
    assert.deepEqual(planToken("real", { config, localAppData: local }), [8895, "tok-real"]);
    assert.equal(tokenAppFor("bare", { workspace: path.join(root, "none") }), "bare");
    assert.throws(() => planToken("bare", { config, localAppData: local }), /no model service token for bare at .*mendix-agentic.*bare\.model-token/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// Every script that reads a model-service token goes through tokenFileFor; none builds the old path itself.
// Comment lines may still mention the old folder (to say it is gone); code may not.
test("SPB-090: no script hard-codes the old %LOCALAPPDATA%\\spb-box token path", () => {
  const roots = [path.join(repo, "planning", "tools"), path.join(repo, "plugins")];
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "fixtures") continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(mjs|js|cjs|ps1)$/.test(e.name) && !/\.test\.mjs$/.test(e.name)) {
        fs.readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
          if (/^\s*(\/\/|#)/.test(line)) return;
          if (/spb-box/.test(line) && /model-token|LOCALAPPDATA/i.test(line)) hits.push(`${path.relative(repo, f)}:${i + 1}: ${line.trim()}`);
        });
      }
    }
  };
  roots.forEach(walk);
  assert.deepEqual(hits, []);
});

// SPB-100: one apps.json for the laptop (C:\Users\Josh) and studio-box (C:\Users\josh52)
test("SPB-100: loadApps resolves ~/ in mpr and workspace to the user's own folder, and leaves other paths alone", () => {
  const root = tmp();
  try {
    const config = path.join(root, "apps.json");
    fs.writeFileSync(config, JSON.stringify({ version: "11.12.6", apps: {
      t: { mpr: "~/Mendix/spb-throwaway/SPB Throwaway.mpr", port: 7796 },
      w: { mpr: "C:/Users/Josh/code/x/App.mpr", workspace: "~\\code\\x" },
      n: { mpr: "C:/a~/b.mpr" },
    } }));
    for (const home of ["C:\\Users\\Josh", "C:\\Users\\josh52"]) {
      const { apps } = loadApps(config, home);
      assert.equal(apps.t.mpr, path.join(home, "Mendix", "spb-throwaway", "SPB Throwaway.mpr"));
      assert.equal(apps.t.port, 7796);
      assert.equal(apps.w.mpr, "C:/Users/Josh/code/x/App.mpr");
      assert.equal(apps.w.workspace, path.join(home, "code", "x"));
      assert.equal(apps.n.mpr, "C:/a~/b.mpr");
    }
    assert.equal(expandHome("~", "C:\\Users\\josh52"), "C:\\Users\\josh52");
    assert.equal(expandHome("~x/y", "C:\\Users\\josh52"), "~x/y", "only ~ followed by a slash is the home folder");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("review of SPB-100: an empty home, or USERPROFILE unset or empty, is refused by name, not guessed at", () => {
  assert.throws(() => expandHome("~/a", ""), /home folder "" isn't a full path/);
  assert.throws(() => expandHome("~/a", "rel"), /home folder "rel" isn't a full path/);
  assert.equal(expandHome("C:/abs/a.mpr", ""), "C:/abs/a.mpr", "a path without ~ needs no home");
  const saved = process.env.USERPROFILE;
  const root = tmp();
  try {
    const config = path.join(root, "apps.json");
    fs.writeFileSync(config, JSON.stringify({ apps: { t: { mpr: "~/Mendix/t.mpr" }, abs: { mpr: "C:/x/App.mpr" } } }));
    for (const v of [undefined, ""]) {
      if (v === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = v;
      assert.throws(() => homeDir(), /USERPROFILE isn't set to a full path/);
      assert.throws(() => expandHome("~/a"), /USERPROFILE isn't set to a full path/);
      // only the ~ entry fails, and only when its path is read
      const { apps } = loadApps(config);
      assert.equal(apps.abs.mpr, "C:/x/App.mpr");
      assert.throws(() => apps.t.mpr, /USERPROFILE isn't set to a full path/);
    }
  } finally {
    if (saved === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = saved;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("SPB-100: the throwaway resolves to this machine's copy, and no plan script reads apps.json around loadApps", () => {
  const { apps } = loadApps();
  assert.equal(apps.throwaway.mpr, path.join(process.env.USERPROFILE, "Mendix", "spb-throwaway", "SPB Throwaway.mpr"));
  for (const f of fs.readdirSync(here).filter((n) => n.endsWith(".mjs") && !n.endsWith(".test.mjs") && n !== "apps.mjs")) {
    assert.doesNotMatch(fs.readFileSync(path.join(here, f), "utf8"), /readFileSync\([^)]*apps\.json/, f);
  }
});

// review round 3 (SPB-090): tokenAppFor takes autonomous.app as open-app.ps1 does: a non-string or a file that isn't
// JSON is refused, no file or no app falls back to the key, and a name the reader refuses is refused when read
test("review of SPB-090: tokenAppFor refuses a non-string autonomous.app and a bad project file, as open-app.ps1 does", () => {
  const root = tmp();
  try {
    const ws = path.join(root, "ws");
    fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
    const project = (text) => fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), text);
    for (const app of [5, true, false, ["a"], { a: 1 }]) {
      project(JSON.stringify({ autonomous: { app } }));
      assert.throws(() => tokenAppFor("key", { workspace: ws }), /has autonomous\.app .*, not a name/, JSON.stringify(app));
    }
    for (const app of [undefined, null, ""]) {
      project(JSON.stringify({ autonomous: app === undefined ? {} : { app } }));
      assert.equal(tokenAppFor("key", { workspace: ws }), "key", JSON.stringify(app));
    }
    project("{ not json");
    assert.throws(() => tokenAppFor("key", { workspace: ws }), /isn't valid JSON; fix it or remove "workspace" from key/);
    assert.equal(tokenAppFor("key", { workspace: path.join(root, "none") }), "key");
    project(JSON.stringify({ autonomous: { app: "café" } }));
    const config = path.join(root, "apps.json");
    fs.writeFileSync(config, JSON.stringify({ apps: { real: { mpr: "y", workspace: ws } } }));
    assert.throws(() => planToken("real", { config, localAppData: root }), /"café" can't name a model-service token/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("review of SPB-100: a USERPROFILE without a drive ('C:rel', '\\\\foo') is refused by name", () => {
  const saved = process.env.USERPROFILE;
  try {
    for (const h of ["C:rel", "\\foo", "/foo", "rel"]) {
      process.env.USERPROFILE = h;
      assert.throws(() => homeDir(), /USERPROFILE isn't set to a full path/, h);
      assert.throws(() => expandHome("~/a", h), /isn't a full path/, h);
    }
    process.env.USERPROFILE = "C:\\Users\\josh52";
    assert.equal(homeDir(), "C:\\Users\\josh52");
  } finally {
    if (saved === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = saved;
  }
});

// SPB-217: every entry says which machines keep its copy, so one missing on this machine isn't taken for a stale entry
test("SPB-217: every apps.json entry names the machines that keep its copy", () => {
  const known = ["laptop", "studio-box-1", "studio-box-2"];
  const { apps, machines } = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8"));
  // "machines" maps each machine's computer name to its label, once each (CLAUDE.md's table; the laptop is CODINGJOSH)
  assert.deepEqual(machines, { CODINGJOSH: "laptop", "DESKTOP-L443UJU": "studio-box-1", "DESKTOP-7AKO0SC": "studio-box-2" });
  assert.deepEqual(Object.values(machines).sort(), known);
  for (const [key, a] of Object.entries(apps)) {
    assert.ok(Array.isArray(a.hosts) && a.hosts.length, `${key} has no "hosts"`);
    for (const h of a.hosts) assert.ok(known.includes(h), `${key} names an unknown host ${JSON.stringify(h)}`);
    assert.equal(new Set(a.hosts).size, a.hosts.length, `${key} names a host twice`);
  }
});
