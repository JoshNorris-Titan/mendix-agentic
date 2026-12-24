// SPB-044: open-app.ps1 -WhatIf against a temporary apps.json and workspace. Starts no Studio Pro and writes no token.
//   node --test planning/tools/open-app.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "open-app.ps1");
const modelMjs = path.join(here, "..", "..", "plugins", "mendix-agentic", "skills", "autonomous", "scripts", "model.mjs");

const AUTO = { app: "real-app", modelPort: 8895, studioProArgs: ["--enable-automation-mode", "--from-project"] };
// `auto` replaces the project's autonomous block; `projectText` replaces the whole file
function fixture({ auto = AUTO, projectText } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-044-"));
  const ws = path.join(root, "Real Project");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(ws, "main"));
  const mpr = path.join(ws, "main", "App.mpr");
  fs.writeFileSync(mpr, "");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), projectText ?? JSON.stringify({
    checkout: "main", mpr: "App.mpr", mcpPort: 7795, studioProVersion: "99.0.0", autonomous: auto,
  }));
  const noProject = path.join(root, "no-project");
  fs.mkdirSync(noProject);
  const local = path.join(root, "LocalAppData");
  fs.mkdirSync(local);
  // version 99.0.0: no real Studio Pro matches it, so the open-version check can't refuse
  const apps = {
    studioPro: "C:/Program Files/Mendix/99.0.0/modeler/studiopro.exe", version: "99.0.0",
    apps: {
      real: { mpr, workspace: ws, port: 7795, args: ["--from-apps-json"], modelPort: 8795 },
      proof: { mpr, port: 7799, args: ["--from-apps-json"], modelPort: 8799 },
      gone: { mpr, workspace: noProject, port: 7798, args: ["--from-apps-json"], modelPort: 8798 },
      drift: { mpr, workspace: ws, port: 7000, args: [] },
    },
  };
  const config = path.join(root, "apps.json");
  fs.writeFileSync(config, JSON.stringify(apps));
  return { root, ws, mpr, local, config };
}

// SPB-213: Windows PowerShell finds its own local folder from USERPROFILE, not LOCALAPPDATA. When a test points USERPROFILE
// at a folder with no AppData\Local in it (or at no full path), that folder comes back empty and PowerShell writes its
// module cache to Microsoft\Windows\PowerShell\ModuleAnalysisCache under the folder it was started in. So the cache goes
// in the fixture's folder by name, and PowerShell starts there (a "C:rel" USERPROFILE resolves under it too).
const own = (f) => ({ PSModuleAnalysisCachePath: path.join(f.root, "ModuleAnalysisCache") });

function whatIf(f, app, env = {}) {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-App", app, "-Config", f.config, "-WhatIf"],
    // the switch keeps a Studio Pro open on this machine (an elevated one included) from changing the results
    { encoding: "utf8", cwd: f.root, env: { ...process.env, LOCALAPPDATA: f.local, SPB_OPEN_APP_SKIP_PROCESS_CHECK: "1", ...own(f), ...env } });
  return { status: r.status, out: r.stdout + r.stderr };
}

// the token file the suite's model.mjs reads for an app, asked of model.mjs itself (it loads a workspace's settings on import)
function suiteTokenFile(f, app) {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e",
    `const m = await import(${JSON.stringify(pathToFileURL(modelMjs).href)}); process.stdout.write(m.tokenFileFor(${JSON.stringify(app)}))`],
    { encoding: "utf8", cwd: f.ws, env: { ...process.env, LOCALAPPDATA: f.local, MENDIX_WORKSPACE: f.ws } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test("a workspace's project file gives the model port, arguments and token name; the token goes where model.mjs reads it", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "real");
    assert.equal(status, 0, out);
    assert.match(out, /settings: model port 8895 from .*mendix-project\.json; args '--enable-automation-mode --from-project' from .*mendix-project\.json; token name real-app from .*mendix-project\.json/);
    assert.match(out, /--web-server-port=8895 /);
    assert.doesNotMatch(out, /--from-apps-json|8795/);
    const want = suiteTokenFile(f, "real-app");
    assert.equal(want, path.join(f.local, "mendix-agentic", "real-app.model-token"));
    assert.ok(out.split(/\r?\n/).includes(`WhatIf: would write a new model service token to ${want}`), out);
    // (PowerShell itself may make LOCALAPPDATA\Microsoft; nothing of ours)
    assert.ok(!fs.existsSync(path.join(f.local, "mendix-agentic")) && !fs.existsSync(path.join(f.local, "spb-box")), "a dry run writes no token");
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

test("an entry with no workspace (a proof copy) keeps apps.json's values, token named by its key", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "proof");
    assert.equal(status, 0, out);
    assert.match(out, /settings: model port 8799 from apps\.json; args '--from-apps-json' from apps\.json; token name proof from the apps\.json key/);
    assert.ok(out.includes(path.join(f.local, "mendix-agentic", "proof.model-token")), out);
    // SPB-090: the plan's scripts read the suite's file (apps.mjs planToken), so the old spb-box copy isn't written
    assert.ok(!out.includes("spb-box"), out);
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

test("a workspace with no project file falls back to apps.json and says so", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "gone");
    assert.equal(status, 0, out);
    assert.match(out, /WARN .*no \.claude\\mendix-project\.json; using apps\.json's values/);
    assert.match(out, /settings: model port 8798 from apps\.json/);
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

test("an MCP port that differs between apps.json and the project file is flagged", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "drift");
    assert.equal(status, 0, out);
    assert.match(out, /WARN .*has mcpPort 7795 but apps\.json opens drift on 7000/);
    assert.match(out, /model port 8895 from .*mendix-project\.json/, "a project's modelPort applies even when apps.json has none");
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

// ---------- review fixes ----------
function withFixture(opts, fn) {
  const f = fixture(opts);
  try { fn(f); } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
}

test("a project modelPort equal to the MCP port is refused with a warning, and apps.json's is used", () => {
  withFixture({ auto: { ...AUTO, modelPort: 7795 } }, (f) => {
    const { status, out } = whatIf(f, "real");
    assert.equal(status, 0, out);
    assert.match(out, /WARN .*autonomous\.modelPort 7795, the same as the MCP port; using apps\.json's model port/);
    assert.match(out, /settings: model port 8795 from apps\.json/);
    assert.match(out, /--web-server-port=8795 /);
    assert.doesNotMatch(out, /--web-server-port=7795/);
  });
});

test("a project modelPort that isn't a whole number above 0 is refused with a warning", () => {
  for (const bad of ["88x", "8895", -1, 0, 88.5]) {
    withFixture({ auto: { ...AUTO, modelPort: bad } }, (f) => {
      const { status, out } = whatIf(f, "real");
      assert.equal(status, 0, out);
      assert.match(out, /WARN .*not a port number; using apps\.json's model port/, `modelPort ${JSON.stringify(bad)}: ${out}`);
      assert.match(out, /--web-server-port=8795 /);
      assert.doesNotMatch(out, /--web-server-port=(88x|8895|-1|0|88\.5) /);
    });
  }
});

test("a project modelPort with no autonomous.app is refused with a warning", () => {
  withFixture({ auto: { modelPort: 8895 } }, (f) => {
    const { status, out } = whatIf(f, "real");
    assert.equal(status, 0, out);
    assert.match(out, /WARN .*autonomous\.modelPort but no autonomous\.app; using apps\.json's model port/);
    assert.match(out, /token name real from the apps\.json key/);
  });
});

test("a project with no modelPort uses apps.json's, and still names the token after autonomous.app", () => {
  withFixture({ auto: { app: "real-app" } }, (f) => {
    const { status, out } = whatIf(f, "real");
    assert.equal(status, 0, out);
    assert.doesNotMatch(out, /WARN/);
    assert.match(out, /settings: model port 8795 from apps\.json; .*token name real-app from .*mendix-project\.json/);
    assert.ok(out.includes(path.join(f.local, "mendix-agentic", "real-app.model-token")), out);
  });
});

test("a project file that isn't valid JSON stops the script and says how to fix it", () => {
  withFixture({ projectText: "{ not json" }, (f) => {
    const { status, out } = whatIf(f, "real");
    assert.notEqual(status, 0, out);
    assert.match(out.replace(/\s+/g, " "), /mendix-project\.json isn't valid JSON; fix it or remove 'workspace' from real in/);
  });
});

test("an empty project file, or one that isn't a JSON object, stops the script the same way", () => {
  for (const text of ["", "   \r\n", "[]", "[1, 2]", "42", "null"]) {
    withFixture({ projectText: text }, (f) => {
      const { status, out } = whatIf(f, "real");
      assert.notEqual(status, 0, `${JSON.stringify(text)}: ${out}`);
      assert.match(out.replace(/\s+/g, " "), /mendix-project\.json isn't valid JSON; fix it or remove 'workspace' from real in/, JSON.stringify(text));
    });
  }
});

test("a Studio Pro argument with whitespace in it is quoted, and one already quoted is left alone", () => {
  withFixture({ auto: { ...AUTO, studioProArgs: ["--enable-automation-mode", "--log-dir=C:/a b/logs", "\"--x=C:/c d\""] } }, (f) => {
    const { status, out } = whatIf(f, "real");
    assert.equal(status, 0, out);
    assert.ok(out.includes(' --enable-automation-mode "--log-dir=C:/a b/logs" "--x=C:/c d" --web-server-port=8895 '), out);
  });
});

test("the process-check switch counts only in a -WhatIf run, and says it was used", () => {
  withFixture({}, (f) => {
    assert.match(whatIf(f, "real").out, /WhatIf: skipping the open Studio Pro and machine checks/);
    assert.match(fs.readFileSync(script, "utf8"), /\$skipProcs = \$dry -and \$env:SPB_OPEN_APP_SKIP_PROCESS_CHECK -eq '1'/);
  });
});

// SPB-100: "~/..." is the Windows user's own folder, so the throwaway's one entry fits the laptop and studio-box
test("an mpr and workspace written ~/... resolve in the user's own folder (USERPROFILE)", () => {
  withFixture({}, (f) => {
    const cfg = JSON.parse(fs.readFileSync(f.config, "utf8"));
    cfg.apps.home = { mpr: "~/Real Project/main/App.mpr", workspace: "~\\Real Project", port: 7795, args: [], modelPort: 8795 };
    fs.writeFileSync(f.config, JSON.stringify(cfg));
    const { status, out } = whatIf(f, "home", { USERPROFILE: f.root });
    assert.equal(status, 0, out);
    assert.ok(out.includes(`"${f.mpr}"`), out);
    assert.match(out, /token name real-app from .*Real Project\\\.claude\\mendix-project\.json/, "the workspace resolved too");
    // another user's folder: the .mpr isn't there, and the error names where it looked
    const other = whatIf(f, "home", { USERPROFILE: path.join(f.root, "someone-else") });
    assert.notEqual(other.status, 0);
    assert.ok(other.out.replace(/\s+/g, " ").includes(`isn't at ${path.join(f.root, "someone-else", "Real Project", "main", "App.mpr")}`), other.out);
  });
});

// review of SPB-100: USERPROFILE empty or unset is named in one line, not a PowerShell binding error or a guessed folder
test("a ~/ entry with USERPROFILE empty or unset stops with one line naming USERPROFILE; a ~ that is a folder isn't an .mpr", () => {
  withFixture({}, (f) => {
    const cfg = JSON.parse(fs.readFileSync(f.config, "utf8"));
    cfg.apps.home = { mpr: "~/Real Project/main/App.mpr", port: 7795, args: [] };
    cfg.apps.homeOnly = { mpr: "~", port: 7795, args: [] };
    fs.writeFileSync(f.config, JSON.stringify(cfg));
    const empty = whatIf(f, "home", { USERPROFILE: "" });
    assert.equal(empty.status, 1, empty.out);
    assert.match(empty.out, /^open-app: USERPROFILE isn't set to a full path \(''\), so home's '~\/Real Project\/main\/App\.mpr' in .* can't be resolved; run from a normal Windows session, or set USERPROFILE\s*$/);
    // unset inside the PowerShell session that runs the script (powershell.exe refills it from the profile at start)
    const env = { ...process.env, LOCALAPPDATA: f.local, SPB_OPEN_APP_SKIP_PROCESS_CHECK: "1", ...own(f) };
    const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command",
      `Remove-Item Env:USERPROFILE -ErrorAction SilentlyContinue\n& '${script}' -App home -Config '${f.config}' -WhatIf\nexit $LASTEXITCODE`], { encoding: "utf8", cwd: f.root, env });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /open-app: USERPROFILE isn't set to a full path/);
    assert.doesNotMatch(r.stdout + r.stderr, /Cannot bind argument|ParameterBindingValidationException/);
    // set, but not where the copy is: the message says "~" was USERPROFILE
    const elsewhere = whatIf(f, "home", { USERPROFILE: path.join(f.root, "someone-else") });
    assert.equal(elsewhere.status, 1);
    assert.match(elsewhere.out.replace(/\s+/g, " "), /isn't at .*someone-else.* \('~' is USERPROFILE, .*someone-else: is that this machine's user folder\?\)/);
    // "~" alone is the user's folder itself, which is no .mpr
    const folder = whatIf(f, "homeOnly", { USERPROFILE: f.root });
    assert.equal(folder.status, 1, folder.out);
    assert.match(folder.out, /homeOnly's \.mpr isn't at/);
    // review round 3: relative to a drive's current folder ("C:rel") or with no drive ("\foo") isn't a full path.
    // SPB-213: the drive-less one names a folder inside the fixture, as "\foo" made the drive's own \foo\AppData\Roaming
    const noDrive = path.join(f.root, "foo").slice(path.parse(f.root).root.length - 1);
    for (const h of ["C:rel", noDrive]) {
      const bad = whatIf(f, "home", { USERPROFILE: h });
      assert.equal(bad.status, 1, bad.out);
      assert.match(bad.out, /^open-app: USERPROFILE isn't set to a full path \('.*'\), so home's '~\/Real Project\/main\/App\.mpr'/m, h);
    }
  });
});

test("apps.json's throwaway is written ~/Mendix/..., not one machine's user folder", () => {
  const apps = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8"));
  assert.equal(apps.apps.throwaway.mpr, "~/Mendix/spb-throwaway/SPB Throwaway.mpr");
});

// SPB-122: an entry with no "mpr" stops with exit 1 and one line (it used to stop on a PowerShell error with exit 0)
test("an apps.json entry with no mpr, or an empty one, exits 1 with one line", () => {
  withFixture({}, (f) => {
    const cfg = JSON.parse(fs.readFileSync(f.config, "utf8"));
    cfg.apps.nompr = { port: 7799, args: [] };
    cfg.apps.emptympr = { mpr: " ", port: 7799, args: [] };
    fs.writeFileSync(f.config, JSON.stringify(cfg));
    for (const app of ["nompr", "emptympr"]) {
      const { status, out } = whatIf(f, app);
      assert.equal(status, 1, out);
      assert.match(out, new RegExp(`^open-app: ${app} in .*apps\\.json has no "mpr"; give it the full path of the app's \\.mpr file\\s*$`));
    }
  });
});

// SPB-147: two entries on one .mpr open one copy on two MCP ports, and the one that names no workspace can't be warned
// about the port its workspace uses (throwaway-1126-a and ameristar-1115-a did, from SPB-093)
test("apps.json opens each .mpr from one entry only", () => {
  const apps = JSON.parse(fs.readFileSync(path.join(here, "apps.json"), "utf8")).apps;
  const seen = new Map();
  for (const [key, a] of Object.entries(apps)) {
    // "~/" is the user's own folder, as open-app.ps1 resolves it, so "~/x" and "C:/Users/<me>/x" are one .mpr
    const full = /^~([\\/]|$)/.test(a.mpr) ? path.join(os.homedir(), a.mpr.slice(1)) : a.mpr;
    const mpr = path.resolve(full).toLowerCase();
    assert.ok(!seen.has(mpr), `${key} opens the same .mpr as ${seen.get(mpr)} (${a.mpr})`);
    seen.set(mpr, key);
  }
});

// ---------- SPB-094: the suite's open checks, side by side on 11.17.0 ----------
// A -WhatIf run with the real process checks on, over a stand-in process list: a function named Get-CimInstance, defined
// before the script runs, wins over the cmdlet in the script and in launch-core.ps1, so no real Studio Pro is looked at.
// the free memory is given (SPB_OPEN_APP_FREE_RAM_GB, a -WhatIf-only setting) so a busy machine can't refuse these
function whatIfWithProcs(f, app, procs, extraEnv = {}) {
  const list = procs.map((p) => `[pscustomobject]@{ ProcessId = ${p.pid}; ExecutablePath = ${p.exe ? `'${p.exe}'` : "$null"}; CommandLine = $null }`).join(", ");
  const cmd = `function Get-CimInstance { @(${list}) }\n& '${script}' -App '${app}' -Config '${f.config}' -WhatIf\nexit $LASTEXITCODE`;
  const env = { ...process.env, LOCALAPPDATA: f.local, SPB_OPEN_APP_FREE_RAM_GB: "64", ...own(f), ...extraEnv };
  delete env.SPB_OPEN_APP_SKIP_PROCESS_CHECK;
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", cmd], { encoding: "utf8", env });
  return { status: r.status, out: r.stdout + r.stderr };
}
const sp = (pid, v) => ({ pid, exe: `C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe` });
function withSideBySide(fn) {
  withFixture({}, (f) => {
    const cfg = JSON.parse(fs.readFileSync(f.config, "utf8"));
    cfg.apps.v1117 = { ...cfg.apps.proof, version: "11.17.0", studioPro: "C:/Program Files/Mendix/11.17.0/modeler/studiopro.exe" };
    fs.writeFileSync(f.config, JSON.stringify(cfg));
    fn(f);
  });
}

test("on 11.17.0 another Studio Pro of the version open is no refusal, as in the suite's launchers; elsewhere it still is", () => {
  withSideBySide((f) => {
    const sbs = whatIfWithProcs(f, "v1117", [sp(10, "11.17.0"), sp(11, "11.12.6")]);
    assert.equal(sbs.status, 0, sbs.out);
    assert.match(sbs.out, /side by side: Studio Pro 11\.17\.0 is proven to run two at once/);
    assert.doesNotMatch(sbs.out, /REFUSE/);
    const not = whatIfWithProcs(f, "proof", [sp(10, "99.0.0")]);
    assert.equal(not.status, 1, not.out);
    assert.match(not.out, /not side by side: Studio Pro 99\.0\.0 refuses/);
    assert.match(not.out, /REFUSE {2}A Studio Pro 99\.0\.0 is already open \(pid 10\)\. Close it first: they share one MCP port setting\./);
    // nothing of the version open: no refusal either way
    assert.equal(whatIfWithProcs(f, "proof", [sp(11, "11.12.6")]).status, 0);
    // a Studio Pro whose version can't be read refuses on 11.17.0 too
    const unknown = whatIfWithProcs(f, "v1117", [{ pid: 12, exe: null }]);
    assert.equal(unknown.status, 1, unknown.out);
    assert.match(unknown.out, /REFUSE {2}A Studio Pro whose version can't be read is open \(pid 12/);
  });
});

// review round 3 (SPB-094): the suite's machine checks (launch.mjs machineProblems) run too, side by side or not
test("an MCP port already listening, or too little free memory, refuses the launch, on 11.17.0 side by side too", async () => {
  const net = await import("node:net");
  const srv = net.createServer().listen(0, "127.0.0.1");
  await new Promise((r) => srv.on("listening", r));
  const held = srv.address().port;
  try {
    withSideBySide((f) => {
      const cfg = JSON.parse(fs.readFileSync(f.config, "utf8"));
      cfg.apps.v1117.port = held;
      fs.writeFileSync(f.config, JSON.stringify(cfg));
      const r = whatIfWithProcs(f, "v1117", [sp(10, "11.17.0")]);
      assert.equal(r.status, 1, r.out);
      assert.match(r.out, new RegExp(`REFUSE  port ${held} is already listening \\(pid ${process.pid}\\)\\. Close what holds it first`));
      const low = whatIfWithProcs(f, "proof", [], { SPB_OPEN_APP_FREE_RAM_GB: "0.5" });
      assert.equal(low.status, 1, low.out);
      assert.match(low.out, /REFUSE  only 0\.5 GB of memory is free and a launch needs 1\.5 GB/);
    });
  } finally { srv.close(); }
  // a real launch runs them before the lock and again inside it; the side-by-side port proof's failures remove the token
  const src = fs.readFileSync(script, "utf8");
  assert.match(src, /else \{ \$refusals \+= @\(Get-OpenProblems [^\n]*\) \+ @\(Get-MachineProblems\) \}/);
  assert.match(src, /\$again = @\(Get-OpenProblems [^\n]*\) \+ @\(Get-MachineProblems\)/);
  assert.match(src, /\$ram = if \(\$dry -and \$env:SPB_OPEN_APP_FREE_RAM_GB\)/, "the memory figure is taken only in a -WhatIf run");
  for (const line of src.split(/\r?\n/).filter((l) => /\$mine/.test(l) && /throw/.test(l))) assert.match(line, /Remove-TokenFiles; throw/, line);
});

// review round 3 (SPB-090): the token's writer keeps its reader's name rule, and a non-string autonomous.app is refused
test("a token name the reader would refuse, or a non-string autonomous.app, stops the launch in one line before anything is written", () => {
  for (const [auto, re] of [
    [{ ...AUTO, app: "café" }, /^open-app: autonomous\.app 'caf[^']+' can't name a model-service token/m],
    [{ ...AUTO, app: "../escape" }, /^open-app: autonomous\.app '\.\.\/escape' can't name a model-service token/m],
    [{ ...AUTO, app: 5 }, /^open-app: .*mendix-project\.json has autonomous\.app 5, not a name/m],
  ]) {
    withFixture({ auto }, (f) => {
      const { status, out } = whatIf(f, "real");
      assert.equal(status, 1, out);
      assert.match(out, re);
      assert.doesNotMatch(out, /WhatIf: would/, "stops before the plan of writes");
    });
  }
});

// review of SPB-094: no Node.js on PATH is one plain line, not PowerShell's "The term 'node' is not recognized"
test("node not on PATH stops with one line saying so", () => {
  withFixture({}, (f) => {
    const nodeDir = path.dirname(process.execPath).toLowerCase();
    const noNode = (process.env.PATH ?? process.env.Path).split(";").filter((p) => p && !p.toLowerCase().startsWith(nodeDir) && !/nodejs/i.test(p)).join(";");
    const { status, out } = whatIf(f, "proof", { PATH: noNode, Path: noNode });
    assert.equal(status, 1, out);
    assert.match(out, /^open-app: node isn't on PATH; open-app\.ps1 needs Node\.js/m);
    assert.doesNotMatch(out, /is not recognized|CommandNotFoundException/);
  });
});

// SPB-120: a lock a crash left (its process isn't Studio Pro any more) is no refusal, and the dry run says it would go
test("-WhatIf says it would remove a stale .mpr.lock and leaves it; a lock that names no process refuses", () => {
  withFixture({}, (f) => {
    const lock = `${f.mpr}.lock`;
    fs.writeFileSync(lock, JSON.stringify({ SessionId: "x", ProcessId: process.pid }));
    const stale = whatIfWithProcs(f, "proof", []);
    assert.equal(stale.status, 0, stale.out);
    assert.match(stale.out, new RegExp(`WhatIf: would remove the app's stale lock: .*names pid ${process.pid}, which is now node, not Studio Pro`));
    // an empty lock is what a power loss leaves: stale too (review of SPB-120); one that isn't JSON can't be told
    fs.writeFileSync(lock, "");
    assert.match(whatIfWithProcs(f, "proof", []).out, /WhatIf: would remove the app's stale lock: .* is empty/);
    fs.writeFileSync(lock, "not json");
    const unknown = whatIfWithProcs(f, "proof", []);
    assert.equal(unknown.status, 1, unknown.out);
    assert.match(unknown.out, /REFUSE {2}proof may be open: .*names no process/);
    assert.equal(fs.existsSync(lock), true, "a dry run removes nothing");
  });
});

test("the side-by-side answer is launch.mjs's own, and a real launch holds the version's launch lock around the port write, the start and the MCP check", () => {
  const s = fs.readFileSync(script, "utf8");
  assert.match(s, /\. \(Join-Path \$core 'launch-core\.ps1'\)/);
  assert.match(s, /m\.sideBySide\(process\.argv\[2\]\)/);
  assert.match(s, /\$refusals \+= @\(Get-OpenProblems \$version \$a\.mpr \$App \$sideBySide \$modelApp\)/);
  assert.doesNotMatch(s, /function Get-LockHolder/, "the suite's Get-LockHolder, not a copy");
  const at = (re) => { const m = re.exec(s); assert.ok(m, String(re)); return m.index; };
  const order = [/\$launch = Enter-VersionLaunch \$version/, /\$again = @\(Get-OpenProblems /, /\nRemove-StaleLock \$a\.mpr \$App/, /set-mcp-port\.mjs'\) \$version \$a\.port/,
    /\$guard = if \(\$sideBySide\) \{ Start-PortGuard /, /Start-StudioProProcess \$studioPro /, /node \(Join-Path \$here 'mcp-ping\.mjs'\)/, /* a lost port is told before a failed open can stop here (SPB-256) */ /Compare-VersionMcpPorts /,
    /Test-PortServedBy /, /finally \{ \$null = Stop-PortGuard \$guard 0; Exit-VersionLaunch \$launch \}/].map(at);
  assert.deepEqual([...order].sort((x, y) => x - y), order);
});

// SPB-226: 11.17.0 took about 6 minutes to open spb-072-proof on studio-box-2, past the old fixed 5-minute lock wait.
// The wait is now lock-wait.ps1 (Wait-FreshLock, Wait-AppLock), for -LockWaitMinutes (default 10) from the launch.
const lockWait = path.join(here, "lock-wait.ps1");
function runLockWait(body) {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command",
    `$ErrorActionPreference = 'Stop'; . '${lockWait}'\n${body}`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return r.stdout.trim();
}
const fakeHolder = "{ param($m) $t = Get-Content -LiteralPath \"$m.lock\" -Raw; if ($t -match 'ProcessId') { [pscustomobject]@{ Id = 4242 } } }";
const q = (s) => s.replace(/'/g, "''");
function withMpr(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-226-"));
  try { const mpr = path.join(root, "App.mpr"); fs.writeFileSync(mpr, ""); fn(mpr); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
// fake process lists: this launch's 11.17.0 (pid 300), one of 11.17.0 open before (pid 100), another version's (pid 200)
const SP = (id, v) => `[pscustomobject]@{ Id = ${id}; Path = 'C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe' }`;
const procsWith = (...ids) => `{ @(${[SP(100, "11.17.0"), SP(200, "11.12.6"), ...ids.map((i) => SP(i, "11.17.0"))].join(", ")}) }`;

test("Wait-FreshLock: a lock written during the wait is seen; one from before the launch doesn't count; the wait runs out", () => {
  withMpr((mpr) => {
    // written on the third look, as Studio Pro writes it minutes in: found then, not before
    const during = runLockWait(`$n = 0; $r = Wait-FreshLock -Mpr '${q(mpr)}' -Launched (Get-Date) -Minutes 1 -PollSeconds 0.2 -Holder ${fakeHolder} ` +
      `-OnPoll { $script:n++; if ($script:n -eq 3) { Set-Content -LiteralPath '${q(mpr)}.lock' -Value '{"ProcessId":4242}' } }\n"$($r.owner.Id) $n"`);
    assert.equal(during, "4242 3");
    // a lock last written before the launch (an earlier session's) is never taken, so the wait runs out with no owner
    fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: 4242 }));
    const old = new Date(Date.now() - 3600_000); fs.utimesSync(`${mpr}.lock`, old, old);
    const stale = runLockWait(`$t0 = Get-Date; $r = Wait-FreshLock -Mpr '${q(mpr)}' -Launched (Get-Date) -Minutes 0.03 -PollSeconds 0.2 -Holder ${fakeHolder}\n` +
      `"$($null -eq $r.owner) $($r.seconds -ge 1) $(((Get-Date) - $t0).TotalSeconds -lt 20) $($r.gone)"`);
    assert.equal(stale, "True True True False");
    // a fresh lock whose holder isn't a running Studio Pro (the holder answers $null) isn't taken either
    fs.writeFileSync(`${mpr}.lock`, "{}");
    assert.equal(runLockWait(`$r = Wait-FreshLock -Mpr '${q(mpr)}' -Launched (Get-Date) -Minutes 0.02 -PollSeconds 0.2 -Holder ${fakeHolder}\n"$($null -eq $r.owner)"`), "True");
    assert.equal(runLockWait("$script:LockWaitDefaultMinutes"), "10");
  });
});

// review of SPB-226: a Studio Pro that dies early used to cost the whole wait
test("Wait-FreshLock ends early once no Studio Pro of this launch has run for the grace, and not during a short handover gap", () => {
  withMpr((mpr) => {
    // gone from the start: ends after the grace (1 s here), far inside the 1-minute wait
    const gone = runLockWait(`$t0 = Get-Date; $r = Wait-FreshLock -Mpr '${q(mpr)}' -Launched (Get-Date) -Minutes 1 -PollSeconds 0.2 -Holder ${fakeHolder} -Alive { @() } -GoneGraceSeconds 1\n` +
      `"$($r.gone) $($null -eq $r.owner) $(((Get-Date) - $t0).TotalSeconds -lt 15)"`);
    assert.equal(gone, "True True True");
    // a gap shorter than the grace (a handover: none on polls 3-5, a new one after) doesn't end it; the lock then comes
    const handover = runLockWait(`$n = 0; $r = Wait-FreshLock -Mpr '${q(mpr)}' -Launched (Get-Date) -Minutes 1 -PollSeconds 0.2 -Holder ${fakeHolder} -GoneGraceSeconds 3 ` +
      `-Alive { if ($script:n -ge 3 -and $script:n -le 5) { @() } else { @(300) } } ` +
      `-OnPoll { $script:n++; if ($script:n -eq 12) { Set-Content -LiteralPath '${q(mpr)}.lock' -Value '{"ProcessId":4242}' } }\n"$($r.gone) $($r.owner.Id) $n"`);
    assert.equal(handover, "False 4242 12");
  });
});

// review of SPB-226: run the failure branch itself, with fake process lists through the $before and version filter
test("Wait-AppLock's failures: still running, none running, and stopped early; only this launch's Studio Pro of the version counts", () => {
  withMpr((mpr) => {
    const call = (procs, extra = "") => runLockWait(`$r = Wait-AppLock -App 'demo' -Mpr '${q(mpr)}' -Version '11.17.0' -Launched (Get-Date) -Minutes 0.03 -PollSeconds 0.2 ` +
      `-Before @(100) -Holder ${fakeHolder} -Processes ${procs} ${extra}\n"$($null -eq $r.owner)|$($r.message)"`);
    // pid 300 is this launch's and runs throughout: a timeout that names it; 100 (open before) and 200 (11.12.6) don't count
    const still = call(procsWith(300));
    assert.match(still, /^True\|Timed out after \d+ s \(-LockWaitMinutes 0\.03\): demo's \.mpr\.lock wasn't rewritten by a running Studio Pro after the launch; Studio Pro 11\.17\.0 pid 300 started by this launch is still running \(close it, or open again with a longer -LockWaitMinutes\)$/);
    // only the ones open before and another version's: none of this launch's runs, and with a grace past the wait it is a timeout
    const none = call(procsWith(), "-GoneGraceSeconds 600");
    assert.match(none, /^True\|Timed out after \d+ s .*; no Studio Pro 11\.17\.0 started by this launch is running$/);
    // with the usual short grace (0.5 s here) the same list ends early and says it stopped
    const stopped = call(procsWith(), "-GoneGraceSeconds 0.5");
    assert.match(stopped, /^True\|Studio Pro 11\.17\.0 stopped after \d+ s, before demo's \.mpr\.lock named it: no Studio Pro 11\.17\.0 started by this launch is running \(it crashed or was closed; see its log\)$/);
    // the filter on its own
    assert.equal(runLockWait(`(Get-LaunchStudioPros '11.17.0' @(100) (& ${procsWith(300, 301)})) -join ','`), "300,301");
  });
});

test("the lock wait takes a number more than 0 and at most 15; the sign-in click is tried through the lock and MCP waits", () => {
  const probs = runLockWait(`foreach ($m in @(0, -5, 1e10, [double]::PositiveInfinity, [double]::NaN, 16, 'x', '', 'NaN', '1e10')) { "$m=$([bool](Get-LockWaitProblem $m))" }\n` +
    `foreach ($m in @(0.01, 10, 15, '15', ' 2.5 ')) { "$m=$([bool](Get-LockWaitProblem $m))" }`);
  assert.equal(probs.split(/\r?\n/).join(" "), "0=True -5=True 10000000000=True Infinity=True NaN=True 16=True x=True =True NaN=True 1e10=True 0.01=False 10=False 15=False 15=False  2.5 =False");
  // review round 2: the longest wait fits the port guard open-app.ps1 starts (launch-core.ps1), with the MCP wait after it
  const core = fs.readFileSync(path.join(here, "..", "..", "plugins", "mendix-agentic", "skills", "open-studio-pro", "scripts", "launch-core.ps1"), "utf8");
  const guardS = Number(core.match(/\$script:PortGuardSeconds = (\d+)/)[1]);
  const [max, mcp] = runLockWait('"$script:LockWaitMaxMinutes $script:McpWaitMinutes"').split(" ").map(Number);
  assert.equal(max, 15);
  assert.ok(guardS >= (max + mcp) * 60, `the port guard (${guardS} s) outlasts the longest lock wait and the MCP wait (${(max + mcp) * 60} s)`);
  // review of SPB-226: the click stopped at a fixed 9 minutes, inside a longer lock wait
  const at = runLockWait("$l = Get-Date '2026-12-18T10:00:00'; foreach ($m in 10, 15, 60) { (Get-SignInDeadline $l $m).ToString('HH:mm') }");
  assert.equal(at.split(/\r?\n/).join(" "), "10:14 10:19 11:04");
});

test("open-app.ps1 waits -LockWaitMinutes (default 10) through Wait-AppLock, refuses 0, more than 15 and text in one line before anything starts", () => {
  withFixture({}, (f) => {
    const run = (...extra) => spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-App", "proof", "-Config", f.config, ...extra, "-WhatIf"],
      { encoding: "utf8", cwd: f.root, env: { ...process.env, LOCALAPPDATA: f.local, SPB_OPEN_APP_SKIP_PROCESS_CHECK: "1", ...own(f) } });
    const dflt = run();
    assert.equal(dflt.status, 0, dflt.stdout + dflt.stderr);
    assert.match(dflt.stdout, /WhatIf: would wait up to 10 min after the launch for proof's \.mpr\.lock/);
    assert.match(run("-LockWaitMinutes", "15").stdout, /would wait up to 15 min/);
    for (const bad of ["0", "-1", "1e10", "16", "30", "1441", "text", "NaN", "Infinity"]) {
      const r = run("-LockWaitMinutes", bad);
      assert.equal(r.status, 1, `${bad}: ${r.stdout}${r.stderr}`);
      assert.match(r.stderr, /^open-app: -LockWaitMinutes must be a number of minutes more than 0 and at most 15; got /m, bad);
      assert.doesNotMatch(r.stderr, /Cannot process argument|ParameterBindingException/, bad);
      assert.equal(r.stderr.trim().split(/\r?\n/).length, 1, `one line: ${r.stderr}`);
      assert.doesNotMatch(r.stdout, /WhatIf: would start/, bad);
    }
  });
  const s = fs.readFileSync(script, "utf8");
  assert.match(s, /\. \(Join-Path \$here 'lock-wait\.ps1'\)/);
  assert.match(s, /\[string\]\$LockWaitMinutes = ''\)/, "taken as text, so a bad value is a refusal, not a binding error");
  assert.match(s, /if \(\$LockWaitMinutes -eq ''\) \{ \$LockWaitMinutes = \$script:LockWaitDefaultMinutes \}/, "one default, lock-wait.ps1's");
  assert.match(s, /Wait-AppLock -App \$App -Mpr \$a\.mpr -Version \$version -Launched \$launched -Minutes \$LockWaitMinutes -Before \$before /);
  assert.match(s, /if \(-not \$owner\) \{ Remove-TokenFiles; throw \$waited\.message \}/);
  assert.match(s, /\$signInDeadline = Get-SignInDeadline \$launched \$LockWaitMinutes/);
  assert.doesNotMatch(s, /AddMinutes\((5|9)\)/, "no fixed lock or sign-in window left");
  // the wait is refused before the first write: its check comes before anything is started
  assert.ok(s.indexOf("Get-LockWaitProblem $LockWaitMinutes") < s.indexOf("Start-StudioProProcess $studioPro"));
});

// SPB-217: a missing .mpr names the machines apps.json keeps the copy on, and this machine by the same kind of label
// (apps.json "machines": computer name -> label), never its computer name beside labels; with no "hosts", as before
test("a missing .mpr names the machines apps.json's hosts keep the copy on, and this machine by its label", () => {
  withFixture({}, (f) => {
    const cfg = JSON.parse(fs.readFileSync(f.config, "utf8"));
    const missing = path.join(f.root, "elsewhere", "App.mpr");
    cfg.apps.away = { mpr: missing, port: 7795, args: [], hosts: ["laptop", "studio-box-1"] };
    cfg.apps.bare = { mpr: missing, port: 7795, args: [] };
    const write = (machines) => fs.writeFileSync(f.config, JSON.stringify({ ...cfg, machines }));
    const flat = (r) => r.out.replace(/\s+/g, " ");
    // the computer name is given by the test, so the result is the same on every machine
    const pc = { COMPUTERNAME: "SPB-TEST-PC" };
    write({ "SPB-TEST-PC": "studio-box-2", OTHER: "laptop" });
    const away = whatIf(f, "away", pc);
    assert.equal(away.status, 1, away.out);
    assert.ok(flat(away).includes(`isn't at ${missing}; apps.json keeps away on laptop, studio-box-1, and this is studio-box-2; fix`), away.out);
    assert.doesNotMatch(away.out, /SPB-TEST-PC/, "the label, not the computer name");
    // a machine the table doesn't name says so, by its computer name
    write({ OTHER: "laptop" });
    assert.ok(flat(whatIf(f, "away", pc)).includes("and this is SPB-TEST-PC (not in apps.json's machines); fix"));
    write(undefined);
    assert.ok(flat(whatIf(f, "away", pc)).includes("and this is SPB-TEST-PC (not in apps.json's machines); fix"));
    const bare = whatIf(f, "bare", pc);
    assert.equal(bare.status, 1, bare.out);
    assert.doesNotMatch(bare.out, /keeps bare on/);
  });
});
