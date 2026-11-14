// screen-demo's path and safety helpers: localhost-only URL, kebab-case names, where recordings
// go, the stop message when Playwright is missing, and what each target records. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  resolveBase, checkName, recordingsDir, loadChromium, playwrightDir, installHint, PLAYWRIGHT_VERSION,
  resolveDeployedBase, deployedSettings, chooseTarget, deployedClickAllowed, CHANGE_WORDS, nameWords, TARGETS,
} from "../skills/screen-demo/scripts/lib/env.mjs";
import { MODAL_OR_PAGE, selectors } from "../skills/screen-demo/scripts/demo-lib.mjs";
import { normalize } from "../lib/settings.mjs";

test("app URL: explicit, then MX_APP_URL, then localAppUrl, then :8080", () => {
  assert.equal(resolveBase("http://localhost:9000/", {}, {}), "http://localhost:9000");
  assert.equal(resolveBase(undefined, { localAppUrl: "http://localhost:8081" }, { MX_APP_URL: "http://127.0.0.1:8090" }), "http://127.0.0.1:8090");
  assert.equal(resolveBase(undefined, { localAppUrl: "http://localhost:8081" }, {}), "http://localhost:8081");
  assert.equal(resolveBase(undefined, {}, {}), "http://localhost:8080");
  assert.equal(resolveBase("http://[::1]:8080", {}, {}), "http://[::1]:8080");
});

test("app URL: anything that is not this machine is refused", () => {
  for (const url of ["https://myapp-accp.mendixcloud.com", "http://10.0.0.5:8080", "file:///C:/x", "not a url"]) {
    assert.throws(() => resolveBase(url, {}, {}), /REFUSED/);
  }
});

test("names must be kebab-case", () => {
  assert.equal(checkName("name", "rolea-approve-order"), "rolea-approve-order");
  for (const bad of ["RoleA", "a b", "a--b", "-a", "a_b", ""]) assert.throws(() => checkName("name", bad), /kebab-case/);
});

test("recordings go under Desktop\\artifacts\\recordings\\<project>\\<ticket>", () => {
  const dir = recordingsDir({ name: "Ameristar Orion X" }, "orx-12", "C:\\Users\\Someone");
  assert.equal(dir, path.join("C:\\Users\\Someone", "Desktop", "artifacts", "recordings", "ameristar-orion-x", "orx-12") + "\\");
  assert.throws(() => recordingsDir({ name: "x" }, "ORX 12"), /kebab-case/);
});

test("no Playwright: a clear stop that says how to install it, not a stack trace or a retired skill", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-pw-"));
  try {
    const env = { MENDIX_PLAYWRIGHT_DIR: dir };
    assert.equal(playwrightDir(env), dir);
    for (const root of [dir, null]) {
      assert.throws(() => loadChromium(root, env), (e) => {
        assert.match(e.message, /^NO-PLAYWRIGHT: /);
        assert.ok(e.message.includes(dir), e.message);
        assert.match(e.message, new RegExp(`npm install playwright@${PLAYWRIGHT_VERSION.replace(/\./g, "\\.")}`));
        assert.match(e.message, /npx playwright install chromium/);
        assert.doesNotMatch(e.message, /scaffold-mirror|mirror/i);
        return true;
      });
    }
    // the default: one folder for every project, under LOCALAPPDATA
    assert.equal(playwrightDir({ LOCALAPPDATA: "C:\\Users\\X\\AppData\\Local" }), path.join("C:\\Users\\X\\AppData\\Local", "mendix-agentic", "playwright"));
    assert.equal(installHint("D:\\pw"), `Install it once, in PowerShell: New-Item -ItemType Directory -Force "D:\\pw"; Set-Location "D:\\pw"; npm init -y; npm install playwright@${PLAYWRIGHT_VERSION}; npx playwright install chromium`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("popup scope falls back to the page; grid selectors quote captions", () => {
  assert.equal(MODAL_OR_PAGE, ":is(.modal-dialog, body:not(:has(.modal-dialog)))");
  assert.equal(selectors.columnHeader('Due "date"'), '[role=columnheader][title="Due \\"date\\""] .column-header');
  assert.equal(selectors.filterInput("fltName"), ".mx-name-fltName input");
  assert.equal(selectors.scope(), "body");
  assert.equal(selectors.scope("dgOrders"), ".mx-name-dgOrders");
  assert.equal(selectors.radioLabel("rbMethod"), ".mx-name-rbMethod label");
});

// SPB-128, SPB-267: what is recorded, and each target's checks.
test("target: app by default or deployed; dev reads as deployed, and the retired mirror as app", () => {
  assert.deepEqual(TARGETS, ["app", "deployed"]);
  assert.equal(chooseTarget(undefined, {}), "app");
  assert.equal(chooseTarget(undefined, { screenDemo: { target: "deployed" } }), "deployed");
  assert.equal(chooseTarget(undefined, { screenDemo: { target: "dev" } }), "deployed");
  assert.equal(chooseTarget(undefined, { screenDemo: { target: "mirror" } }), "app");
  assert.equal(chooseTarget("dev", {}), "deployed");
  assert.equal(chooseTarget("app", { screenDemo: { target: "deployed" } }), "app");
  assert.throws(() => chooseTarget("prod", {}), /REFUSED/);
  // through the settings reader: an old file's values arrive already under the new names
  const old = normalize({ screenDemo: { target: "mirror", mirrorPort: 5174 } }, null, { home: "H" });
  assert.equal(chooseTarget(undefined, old), "app");
  const dev = normalize({ screenDemo: { target: "dev", dev: { url: "https://demo-development.mendixcloud.com" } }, cloud: { subdomain: "demo" } }, null, { home: "H" });
  assert.equal(chooseTarget(undefined, dev), "deployed");
  assert.equal(resolveDeployedBase(undefined, dev), "https://demo-development.mendixcloud.com");
});

test("settings: a bad target falls back to app and says so", () => {
  const s = normalize({ screenDemo: { target: "production" } }, null, { home: "H" });
  assert.equal(s.screenDemo.target, "app");
  assert.ok(s.problems.some((p) => p.startsWith("screenDemo.target")));
});

test("deployed URL: the configured https address only, never production or this machine", () => {
  const at = (url, sub) => ({ screenDemo: { deployed: { url } }, ...(sub ? { cloud: { subdomain: sub } } : {}) });
  const p = at("https://titantime100-development.mendixcloud.com/", "titantime100");
  assert.equal(resolveDeployedBase(undefined, p), "https://titantime100-development.mendixcloud.com");
  assert.equal(resolveDeployedBase("https://titantime100-development.mendixcloud.com", p), "https://titantime100-development.mendixcloud.com");
  assert.throws(() => resolveDeployedBase("https://titantime100.mendixcloud.com", p), /REFUSED/);
  assert.throws(() => resolveDeployedBase(undefined, {}), /NO-DEPLOYED-URL/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://titantime100.mendixcloud.com", "titantime100")), /is production/);
  assert.throws(() => resolveDeployedBase(undefined, at("http://x-dev.mendixcloud.com", "x")), /https/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://localhost:8080")), /this machine/);
  // a mendixcloud.com address needs cloud.subdomain: without it production can't be told apart (an app name may hold a dash)
  for (const url of ["https://titantime100.mendixcloud.com", "https://my-app.mendixcloud.com", "https://myapp-accp.mendixcloud.com", "https://myapp-production.mendixcloud.com"]) {
    assert.throws(() => resolveDeployedBase(undefined, at(url)), /may be production: set "cloud": \{ "subdomain"/, url);
  }
  // with it: only <subdomain>-<environment>, and never a production environment's name
  assert.throws(() => resolveDeployedBase(undefined, at("https://my-app.mendixcloud.com", "my-app")), /is production/);
  assert.equal(resolveDeployedBase(undefined, at("https://my-app-test.mendixcloud.com", "my-app")), "https://my-app-test.mendixcloud.com");
  assert.equal(resolveDeployedBase(undefined, at("https://myapp-accp.mendixcloud.com", "myapp")), "https://myapp-accp.mendixcloud.com");
  for (const env of ["production", "prod", "prd", "live"]) {
    assert.throws(() => resolveDeployedBase(undefined, at(`https://my-app-${env}.mendixcloud.com`, "my-app")), /production environment/, env);
  }
  assert.throws(() => resolveDeployedBase(undefined, at("https://other-dev.mendixcloud.com", "my-app")), /not one of this app's environments/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://a.b-dev.mendixcloud.com", "b")), /not one of this app's environments/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://my-app-.mendixcloud.com", "my-app")), /not one of this app's environments/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://time.titanconsulting.net", "time")), /may be production/);
  // a free sandbox
  assert.equal(resolveDeployedBase(undefined, at("https://myapp-sandbox.mxapps.io")), "https://myapp-sandbox.mxapps.io");
  for (const host of ["myapp.mxapps.io", "-sandbox.mxapps.io", "a--sandbox.mxapps.io"]) {
    assert.throws(() => resolveDeployedBase(undefined, at(`https://${host}`)), /may be production/, host);
  }
  // a user name or password is refused; an @ in the query or fragment is not one, and path, query and fragment are dropped
  assert.throws(() => resolveDeployedBase(undefined, at("https://evil.com@my-app-dev.mendixcloud.com", "my-app")), /user name or password/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://u:p@my-app-dev.mendixcloud.com", "my-app")), /user name or password/);
  assert.equal(resolveDeployedBase(undefined, at("https://my-app-dev.mendixcloud.com/p/home?x=@y#@evil", "my-app")), "https://my-app-dev.mendixcloud.com");
  assert.equal(resolveDeployedBase("https://my-app-dev.mendixcloud.com/other/path", at("https://my-app-dev.mendixcloud.com", "my-app")), "https://my-app-dev.mendixcloud.com");
  assert.throws(() => resolveDeployedBase("https://my-app-test.mendixcloud.com", at("https://my-app-dev.mendixcloud.com", "my-app")), /records https:\/\/my-app-dev/);
  // an unnormalised project with the old screenDemo.dev block still works
  assert.equal(resolveDeployedBase(undefined, { screenDemo: { dev: { url: "https://myapp-dev.mendixcloud.com" } }, cloud: { subdomain: "myapp" } }), "https://myapp-dev.mendixcloud.com");
  assert.deepEqual(deployedSettings({ screenDemo: { dev: { url: "a", passwordEnv: "X" }, deployed: { url: "b" } } }), { url: "b", passwordEnv: "X" });
});

test("deployed: look only, except for the listed change accounts", () => {
  for (const t of ["Approve", "Submit week", "Save", "Delete", "Export to Excel", "Forgot password?", "Reject", "Send",
    "Yes", "Proceed", "Create", "Accept", "Decline", "Update", "Apply", "Close ticket", "Cancel order", "Generate", "Run", "Clock in", "New", "Cancel"]) {
    assert.equal(deployedClickAllowed(t, "someone", ["manual_pm"]), false, t);
    assert.equal(deployedClickAllowed(t, "Manual_PM", ["manual_pm"]), true, t);
  }
  for (const t of ["Reports", "Open", "View details", "Next week", "Back", "Search", "Docs", "Show tasks"]) assert.equal(deployedClickAllowed(t, "someone", []), true, t);
  // no caption (an icon): can't be told apart, refused
  assert.equal(deployedClickAllowed("", "someone", [], "btnHome"), false);
  assert.equal(deployedClickAllowed("  ", "someone", []), false);
  // the widget name counts too: an icon labelled only by its name
  assert.equal(deployedClickAllowed("×", "someone", [], "btnDeleteRow"), false);
  assert.equal(deployedClickAllowed("Week", "someone", [], "btnApproveWeek"), false);
  assert.equal(deployedClickAllowed("Next", "someone", [], "btnWeekNext"), true);
  assert.equal(nameWords("btnApproveWeek"), "btn approve week");
  assert.equal(deployedClickAllowed("Approve", "", []), false);
  assert.ok(CHANGE_WORDS instanceof RegExp);
});

test("screen-demo names no mirror target, port or engine any more", () => {
  const dir = new URL("../skills/screen-demo/", import.meta.url);
  const files = ["SKILL.md", "reference/writing-a-demo.md", "scripts/demo-lib.mjs", "scripts/lib/env.mjs"];
  for (const f of files) {
    const text = fs.readFileSync(new URL(f, dir), "utf8");
    for (const gone of [/mirrorPort/, /MIRROR_URL/, /ensureMirror/, /NOT-THE-MIRROR/, /ASK-FIRST/, /askedFirst/, /scaffold-mirror/, /mirror-limits/]) {
      assert.doesNotMatch(text, gone, `${f}: ${gone}`);
    }
  }
  assert.ok(!fs.existsSync(new URL("reference/mirror-limits.md", dir)));
});

