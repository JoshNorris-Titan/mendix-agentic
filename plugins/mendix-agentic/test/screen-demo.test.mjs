// screen-demo's path and safety helpers: localhost-only URL, kebab-case names, where recordings
// go, the stop message when Playwright is missing, and what each target records. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  resolveBase, stateAppUrl, checkName, recordingsDir, loadChromium, playwrightDir, installHint, PLAYWRIGHT_VERSION,
  resolveDeployedBase, deployedSettings, chooseTarget, deployedClickAllowed, CHANGE_WORDS, nameWords, TARGETS,
  isProduction, readsAsChange, wordForms, xasChange,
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

test("app URL: the address the last local run answered on (.claude/state/app-url) comes before localAppUrl (SPB-076)", () => {
  assert.equal(resolveBase(undefined, { localAppUrl: "http://localhost:8081" }, {}, "http://localhost:8082/"), "http://localhost:8082");
  assert.equal(resolveBase(undefined, {}, { MX_APP_URL: "http://127.0.0.1:8090" }, "http://localhost:8082/"), "http://127.0.0.1:8090", "MX_APP_URL still wins");
  assert.throws(() => resolveBase(undefined, {}, {}, "http://10.0.0.5:8082"), /REFUSED/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-url-"));
  try {
    assert.equal(stateAppUrl(dir), null);
    fs.mkdirSync(path.join(dir, ".claude", "state"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude", "state", "app-url"), "http://localhost:8082/\n");
    assert.equal(stateAppUrl(dir), "http://localhost:8082/");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const plugin = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  assert.match(fs.readFileSync(path.join(plugin, "skills", "screen-demo", "scripts", "demo-lib.mjs"), "utf8"), /resolveBase\(baseIn, project, process\.env, stateAppUrl\(root\)\)/);
  assert.match(fs.readFileSync(path.join(plugin, "skills", "autonomous", "scripts", "run-app.ps1"), "utf8"), /WriteAllText\(\$appUrlFile, "\$url`n"\)/, "run-app.ps1 records where the app answered");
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

// what is recorded, and each target's checks.
test("target: app by default or deployed", () => {
  assert.deepEqual(TARGETS, ["app", "deployed"]);
  assert.equal(chooseTarget(undefined, {}), "app");
  assert.equal(chooseTarget(undefined, { screenDemo: { target: "deployed" } }), "deployed");
  assert.equal(chooseTarget("app", { screenDemo: { target: "deployed" } }), "app");
  assert.throws(() => chooseTarget("prod", {}), /REFUSED/);
  assert.throws(() => chooseTarget("dev", {}), /REFUSED/);
  const s = normalize({ screenDemo: { target: "deployed", deployed: { url: "https://demo-development.mendixcloud.com" } }, cloud: { subdomain: "demo" } }, null, { home: "H" });
  assert.equal(chooseTarget(undefined, s), "deployed");
  assert.equal(resolveDeployedBase(undefined, s), "https://demo-development.mendixcloud.com");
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
});

test("deployed: look only, except for the listed change accounts", () => {
  for (const t of ["Approve", "Submit week", "Save", "Delete", "Export to Excel", "Forgot password?", "Reject", "Send",
    "Yes", "Proceed", "Create", "Accept", "Decline", "Update", "Apply", "Cancel order", "Generate", "Run", "Clock in", "New"]) {
    assert.equal(deployedClickAllowed(t, "someone", ["manual_pm"]), false, t);
    assert.equal(deployedClickAllowed(t, "Manual_PM", ["manual_pm"]), true, t);
  }
  for (const t of ["Reports", "Open", "View details", "Next week", "Back", "Search", "Docs", "Show tasks", "Close", "Cancel", "Address", "Settings"]) assert.equal(deployedClickAllowed(t, "someone", []), true, t);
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

test("the look-only word check: Close and Cancel go ahead; Approved and Paid style forms are caught (SPB-169)", () => {
  for (const t of ["Close", "Cancel", "Close window", "Cancel and go back", "OK", "Back", "Reports", "Address", "Products", "Delivery", "Settings", "Overview"]) {
    assert.equal(readsAsChange(t), false, t);
  }
  for (const t of ["Approved", "Approving", "Approval", "Paid", "Pay now", "Submitted", "Submitting", "Saved", "Deleted", "Removed",
    "Copied", "Applied", "Sent", "Running", "Ordered", "Booked", "Committed", "Mark as paid", "Send for approval", "Archived"]) {
    assert.equal(readsAsChange(t), true, t);
    assert.equal(deployedClickAllowed(t, "someone", []), false, t);
  }
  assert.deepEqual(wordForms("approve").sort(), ["approve", "approved", "approving"]);
  assert.ok(wordForms("submit").includes("submitted") && wordForms("copy").includes("copied"));
  // widget and microflow names are read as words
  assert.equal(readsAsChange(nameWords("btnApproveWeek")), true);
  assert.equal(readsAsChange(nameWords("OCH_Note_Save")), true);
  // a bare Close or Cancel leaves a screen; Close or Cancel followed by a thing is a change (review of 2.34.0)
  for (const t of ["Close ticket", "Cancel order", "Closing the week", "Cancel booking request"]) assert.equal(readsAsChange(t), true, t);
  assert.equal(readsAsChange(nameWords("btnCloseWeek")), true);
  assert.equal(readsAsChange(nameWords("btnClose")), false);
  assert.equal(readsAsChange("Closed tickets"), false, "a view named for a state, not a command");
  assert.equal(deployedClickAllowed("Close", "viewer", [], "btnCloseTicket"), false);
  assert.equal(deployedClickAllowed("Close", "viewer", [], "btnClose"), true);
});

test("the look-only network check: commits, deletes and microflows that read as a change (SPB-169)", () => {
  const j = (o) => JSON.stringify(o);
  assert.equal(xasChange(j({ action: "commit", params: { entity: "Mod.Week" } })), "commit Mod.Week");
  assert.equal(xasChange(j({ action: "delete" })), "delete");
  assert.equal(xasChange(j({ action: "executeaction", params: { actionname: "Mod.OCH_Note_Save" } })), "executeaction Mod.OCH_Note_Save");
  assert.equal(xasChange(j({ action: "executeaction", params: { actionname: "Mod.ACT_Week_Approve" } })), "executeaction Mod.ACT_Week_Approve");
  // reads, sign-in and sign-out, and microflows that read as looking, go ahead
  for (const b of [j({ action: "retrieve_by_xpath", params: { entity: "Mod.Week" } }), j({ action: "login" }), j({ action: "logout" }),
    j({ action: "executeaction", params: { actionname: "Mod.DS_Weeks" } }), j({ action: "executeaction", params: { actionname: "Mod.ACT_Week_Open" } }), "not json", ""]) {
    assert.equal(xasChange(b), "", b);
  }
});

test("the look-only network check on Mendix 10/11 request shapes, as Titan Time dev sends them (SPB-185)", () => {
  const j = (o) => JSON.stringify(o);
  // a data source's read: runtimeOperation with options, always fine
  const read = j({ action: "runtimeOperation", operationId: "N4tSsYWZ4lqqvlCEV2GBqg", params: { MonthlyHoursReport: {} }, options: {}, changes: {}, objects: [] });
  assert.equal(xasChange(read), "");
  assert.equal(xasChange(read, { recentAction: false }), "");
  // a microflow call (an on-change, a button): validationGuids, no options, no name
  const call = j({ action: "runtimeOperation", operationId: "lEm9quGViF6/qlIX7u7qnA", params: { MonthlyHoursReport: {} }, validationGuids: [], changes: {}, objects: [] });
  assert.equal(xasChange(call, { recentAction: true }), "", "a step that passed the word check started it");
  assert.match(xasChange(call, { recentAction: false }), /^runtimeOperation lEm9quGViF6\/qlIX7u7qnA \(a microflow call no step started\)$/);
  assert.match(xasChange(j({ action: "runtimeOperation", operationId: "x", params: {}, asyncid: "a1", changes: {}, objects: [] })), /no step started/);
  // the client's own commit and delete (params.guids), and an offline sync with changes or deletes
  assert.equal(xasChange(j({ action: "commit", params: { guids: ["1"] }, changes: {}, objects: [{ objectType: "Main.Week" }] }), { recentAction: true }), "commit Main.Week");
  assert.equal(xasChange(j({ action: "delete", params: { guids: ["1"] }, changes: {}, objects: [] }), { recentAction: true }), "delete");
  assert.match(xasChange(j({ action: "synchronize_objects", changes: { 1: {} }, deletes: [] })), /synchronize_objects/);
  assert.equal(xasChange(j({ action: "synchronize_objects", changes: {}, deletes: [] })), "");
  // sign-in, session data, sign-out
  for (const a of ["login", "get_session_data", "logout", "keepalive"]) assert.equal(xasChange(j({ action: a, params: {} })), "", a);
});

test("production is recognised by the project setting and production words in the address or environment name (SPB-171)", () => {
  const at = (url, sub, deployed = {}) => ({ screenDemo: { deployed: { url, ...deployed } }, ...(sub ? { cloud: { subdomain: sub } } : {}) });
  // a production word as a part of the name, anywhere in the address
  assert.equal(isProduction("https://app-prod-eu.mendixcloud.com", at(null, "app")), true);
  assert.equal(isProduction("https://app-prod-eu.mendixcloud.com", {}), true);
  for (const host of ["app-production.mendixcloud.com", "app-live.mendixcloud.com", "app-prd.mendixcloud.com", "prod.example.com", "time.live.example.com", "app.mendixcloud.com"]) {
    assert.equal(isProduction(`https://${host}`, at(null, "app")), true, host);
  }
  // not a whole part: product, delivery, the app's own name
  for (const host of ["app-test.mendixcloud.com", "app-accp.mendixcloud.com", "productapp-test.mendixcloud.com", "delivery-dev.mendixcloud.com", "app-sandbox.mxapps.io"]) {
    assert.equal(isProduction(`https://${host}`, at(null, "app")), false, host);
  }
  assert.equal(isProduction("https://prod-tracker-test.mendixcloud.com", at(null, "prod-tracker")), false, "the app's own name may hold the word");
  // the project's settings: production: true, or an environment name
  assert.equal(isProduction("https://app-test.mendixcloud.com", at(null, "app", { production: true })), true);
  assert.equal(isProduction("https://app-test.mendixcloud.com", at(null, "app", { environment: "Production-EU" })), true);
  assert.equal(isProduction("https://app-test.mendixcloud.com", at(null, "app", { environment: "Acceptance" })), false);
  // this machine never is
  assert.equal(isProduction("http://localhost:8080", {}), false);
  // and a deployed address recognised as production is refused unless the project says it is production
  assert.throws(() => resolveDeployedBase(undefined, at("https://app-prod-eu.mendixcloud.com", "app")), /production environment \("prod-eu"\)/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://app-test.mendixcloud.com", "app", { environment: "live" })), /may be production/);
  assert.equal(resolveDeployedBase(undefined, at("https://app.mendixcloud.com", "app", { production: true })), "https://app.mendixcloud.com");
  assert.equal(resolveDeployedBase(undefined, at("https://time.example.com", null, { production: true })), "https://time.example.com");
  // production: true still refuses plain http, this machine and a user name in the address
  assert.throws(() => resolveDeployedBase(undefined, at("http://app.mendixcloud.com", "app", { production: true })), /https/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://localhost", null, { production: true })), /this machine/);
  assert.throws(() => resolveDeployedBase(undefined, at("https://u:p@app.mendixcloud.com", "app", { production: true })), /user name or password/);
});


// SPB-110: a flow that ends by opening a page (or closing back to one) behaves differently depending on where it was
// started, so the plan's Demo line lists every screen that can start it, the demo records it from each, and the
// The Code Reviewer checks the list is complete.
test("a flow ending on a page is demoed from every screen that can start it (SPB-110)", () => {
  const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const read = (...p) => fs.readFileSync(path.join(PLUGIN, ...p), "utf8").replace(/\r\n/g, "\n");
  const plan = read("skills", "solution-architect", "SKILL.md");
  assert.match(plan, /\*\*A flow that opens a page or returns to one at its end\*\*/);
  assert.match(plan, /the Demo line lists \*\*every\s+screen that can start it\*\*, found from the live model \(the flows that call it, up to a page;\s+the buttons and events on pages and snippets that run it; menu items; the home page\)/);
  assert.match(plan, /[Tt]he reviewer checks the list is complete/);
  assert.match(read("skills", "solution-architect", "templates", "plan.md"), /for a flow that opens or returns to a page at its end, \*\*start screens:\*\*\s+every screen that can start it, from the model \(callers, buttons, menu items\), each recorded\s+once/);
  const demo = read("skills", "screen-demo", "SKILL.md");
  assert.match(demo, /record the flow\s+once from \*\*each\*\* listed screen, and let the captions name the start screen/);
  assert.match(demo, /A listed screen not recorded is\s+named under NOT SHOWN/);
  assert.match(demo, /DEMO {3}<path> — <target> — <role> — <start screen, when the Demo line lists them> —/);
  const reviewer = read("agents", "model-reviewer.md");
  assert.match(reviewer, /and the \*\*Demo\*\* line under \*How we'll know it worked\*/);
  assert.match(reviewer, /\*\*Every screen that can start a flow is in the demo\.\*\*/);
  assert.match(reviewer, /A screen missing from the list, or no list for such a flow, is\s+a finding \(SHOULD FIX\)/);
  assert.match(read("skills", "code-reviewer", "SKILL.md"), /Documents\*\* sections and the \*\*Demo\*\* line, and nothing else in it/);
  assert.match(read("workflows", "model-review.js"), /Out of scope and Documents sections, and its Demo line\./);
});

// SPB-151: the video is cut so it opens where the first sign-in finished, with Playwright's own ffmpeg.
test("cut: the ffmpeg Playwright installed, re-encoding with the VP8 or VP9 encoder it has (SPB-151)", async () => {
  const { browsersDir, ffmpegRevision, ffmpegPath, cutArgs, cutStart } = await import("../skills/screen-demo/scripts/trim.mjs");
  assert.equal(browsersDir({ PLAYWRIGHT_BROWSERS_PATH: "D:\\pw" }), "D:\\pw");
  assert.equal(browsersDir({ LOCALAPPDATA: "C:\\L" }), path.join("C:\\L", "ms-playwright"));
  assert.equal(browsersDir({ PLAYWRIGHT_BROWSERS_PATH: "0", MENDIX_PLAYWRIGHT_DIR: "D:\\pw" }), path.join("D:\\pw", "node_modules", "playwright-core", ".local-browsers"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trim-"));
  try {
    const pw = path.join(dir, "pw"), browsers = path.join(dir, "browsers");
    const env = { MENDIX_PLAYWRIGHT_DIR: pw, PLAYWRIGHT_BROWSERS_PATH: browsers };
    assert.equal(ffmpegRevision(env), null);
    assert.equal(ffmpegPath(env), null);
    fs.mkdirSync(path.join(pw, "node_modules", "playwright-core"), { recursive: true });
    fs.writeFileSync(path.join(pw, "node_modules", "playwright-core", "browsers.json"), JSON.stringify({ browsers: [{ name: "chromium", revision: "1" }, { name: "ffmpeg", revision: "1011" }] }));
    assert.equal(ffmpegRevision(env), "1011");
    assert.equal(ffmpegPath(env), null, "not installed");
    const video = path.join(dir, "v.webm");
    fs.writeFileSync(video, "uncut");
    assert.throws(() => cutStart(video, 8, env), /NO-FFMPEG/);
    assert.equal(fs.readFileSync(video, "utf8"), "uncut", "a failed cut leaves the video as it was");
    assert.throws(() => cutStart(video, 0, env), /nothing to cut/);
    const exe = process.platform === "win32" ? "ffmpeg-win64.exe" : process.platform === "darwin" ? "ffmpeg-mac" : "ffmpeg-linux";
    fs.mkdirSync(path.join(browsers, "ffmpeg-1011"), { recursive: true });
    fs.writeFileSync(path.join(browsers, "ffmpeg-1011", exe), "");
    assert.equal(ffmpegPath(env), path.join(browsers, "ffmpeg-1011", exe));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  const vp8 = cutArgs("in.webm", "out.webm", 7.456, " V....D libvpx               libvpx VP8 (codec vp8)\n");
  assert.deepEqual(vp8.slice(vp8.indexOf("-ss"), vp8.indexOf("-ss") + 4), ["-ss", "7.46", "-i", "in.webm"], "seek before the input: exact to the frame");
  assert.ok(vp8.includes("libvpx") && !vp8.includes("libvpx-vp9") && !vp8.includes("copy"));
  assert.equal(vp8.at(-1), "out.webm");
  const vp9 = cutArgs("in.webm", "out.webm", 3, " V....D libvpx-vp9           libvpx VP9 (codec vp9)\n");
  assert.ok(vp9.includes("libvpx-vp9"));
  assert.throws(() => cutArgs("a", "b", 3, " V....D mjpeg  MJPEG\n"), /NO-ENCODER/);
});

test("cut: finish() cuts to where the first sign-in finished, or mark(); a failed cut keeps the video (SPB-151)", () => {
  const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const lib = fs.readFileSync(path.join(PLUGIN, "skills", "screen-demo", "scripts", "demo-lib.mjs"), "utf8").replace(/\r\n/g, "\n");
  // both sign-ins note the start after their caption is painted, so the video opens on that caption
  assert.equal((lib.match(/if \(text !== undefined\) await caption\(text\);\n\s+signInDone\(\);/g) || []).length, 2);
  assert.match(lib, /const why = String\(e\.stderr \|\| ""\)/, "NOT CUT gives ffmpeg's own reason");
  assert.match(lib, /const signInDone = \(\) => \{\n\s+if \(startAt !== null\) return;\n\s+if \(cutSignIn\) mark\(\);/, "only the first sign-in, and never over mark()");
  assert.match(lib, /(?:const|let) fromClock = startAt > 0\.5 \? startAt : \(firstPageAt \?\? 0\);/);
  assert.match(lib, /modal, row, mark, signOut,/, "mark() is returned as it is (sync)");
  const skill = fs.readFileSync(path.join(PLUGIN, "skills", "screen-demo", "SKILL.md"), "utf8");
  assert.match(skill, /\*\*The sign-in is cut off:\*\*/);
  assert.match(skill, /\*\*NOT CUT\*\*/);
});
