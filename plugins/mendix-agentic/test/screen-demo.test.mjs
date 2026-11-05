// screen-demo's path and safety helpers: localhost-only URL, kebab-case names, where recordings
// go, and the stop message when the mirror's Playwright is missing. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveBase, checkName, recordingsDir, loadChromium } from "../skills/screen-demo/scripts/lib/env.mjs";
import { MODAL_OR_PAGE, selectors } from "../skills/screen-demo/scripts/demo-lib.mjs";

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

test("no mirror Playwright: a clear stop, not a stack trace", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-demo-"));
  try {
    assert.throws(() => loadChromium(ws), /NO-PLAYWRIGHT/);
    assert.throws(() => loadChromium(null), /NO-PLAYWRIGHT/);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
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

// SPB-128: what is recorded, and each target's checks.
import { resolveMirrorBase, resolveDevBase, chooseTarget, checkProvenance, ensureMirror, devClickAllowed, CHANGE_WORDS, nameWords } from "../skills/screen-demo/scripts/lib/env.mjs";
import { MIRROR_CHROME_CSS } from "../skills/screen-demo/scripts/demo-lib.mjs";
import { normalize } from "../lib/settings.mjs";

test("target: the project's setting, app by default; the real app on a mirror project needs asking first", () => {
  assert.equal(chooseTarget(undefined, {}), "app");
  assert.equal(chooseTarget(undefined, { screenDemo: { target: "mirror" } }), "mirror");
  assert.equal(chooseTarget("dev", { screenDemo: { target: "mirror" } }), "dev");
  assert.throws(() => chooseTarget("app", { screenDemo: { target: "mirror" } }), /ASK-FIRST/);
  assert.equal(chooseTarget("app", { screenDemo: { target: "mirror" } }, { askedFirst: true }), "app");
  assert.throws(() => chooseTarget("prod", {}), /REFUSED/);
});

test("settings: a bad target falls back to app and says so", () => {
  const s = normalize({ screenDemo: { target: "production" } }, null, { home: "H" });
  assert.equal(s.screenDemo.target, "app");
  assert.ok(s.problems.some((p) => p.startsWith("screenDemo.target")));
});

test("mirror URL: explicit, then MIRROR_URL, then 127.0.0.1:<mirrorPort>; this machine only", () => {
  assert.equal(resolveMirrorBase(undefined, { screenDemo: { mirrorPort: 5180 } }, {}), "http://127.0.0.1:5180");
  assert.equal(resolveMirrorBase(undefined, {}, { MIRROR_URL: "http://localhost:5174/" }), "http://localhost:5174");
  assert.equal(resolveMirrorBase(undefined, {}, {}), "http://127.0.0.1:5173");
  assert.throws(() => resolveMirrorBase("http://192.168.1.4:5173", {}, {}), /REFUSED/);
});

test("mirror: it must be this project's mirror, not the app or another project's", () => {
  const project = { checkoutDir: "C:\\Mendix\\Titan Time\\main", mirrorDir: "C:\\Mendix\\Titan Time\\ui" };
  checkProvenance({ checkout: { path: "c:/mendix/titan time/main/" } }, "http://127.0.0.1:5173", project);
  assert.throws(() => checkProvenance(null, "http://127.0.0.1:5173", project), /NOT-THE-MIRROR/);
  assert.throws(() => checkProvenance({ checkout: { path: "C:\\Mendix\\WebCoQuote\\Sales-main" } }, "http://127.0.0.1:5173", project), /WRONG-MIRROR.*WebCoQuote/);
});

test("mirror: something else on the port is refused, not started over", async () => {
  const project = { checkoutDir: "C:\\x\\main", mirrorDir: "C:\\x\\ui" };
  const appLike = async () => ({ ok: true, headers: new Map([["content-type", "text/html"]]), json: async () => ({}) });
  await assert.rejects(ensureMirror("http://127.0.0.1:8080", project, { fetchImpl: appLike }), /NOT-THE-MIRROR/);
  const ours = async () => ({ ok: true, headers: new Map([["content-type", "application/json"]]), json: async () => ({ checkout: { path: "C:\\x\\main" } }) });
  assert.deepEqual(await ensureMirror("http://127.0.0.1:5173", project, { fetchImpl: ours }), { started: null });
  const nothing = async () => { throw new Error("ECONNREFUSED"); };
  await assert.rejects(ensureMirror("http://127.0.0.1:5173", { checkoutDir: "C:\\x\\main", mirrorDir: null }, { fetchImpl: nothing }), /NOT-THE-MIRROR/);
});

test("mirror: only its own control bar is hidden, never the page (<html> carries the same attribute)", () => {
  assert.equal(MIRROR_CHROME_CSS, '#mirror-chrome,[data-mirror-chrome="bar"]{display:none!important}');
  assert.doesNotMatch(MIRROR_CHROME_CSS, /\[data-mirror-chrome\]/);
  // The bar renders in a shadow root page CSS can't reach; the library hides its host by id.
  const chrome = fs.readFileSync(new URL("../mirror/template/src/app/Chrome.tsx", import.meta.url), "utf8");
  assert.match(chrome, /host\.id = "mirror-chrome"/, "the mirror's bar host still has the id the library hides");
});

test("dev URL: the configured https address only, never production or this machine", () => {
  const p = { screenDemo: { dev: { url: "https://titantime100-development.mendixcloud.com/" } }, cloud: { subdomain: "titantime100" } };
  assert.equal(resolveDevBase(undefined, p), "https://titantime100-development.mendixcloud.com");
  assert.equal(resolveDevBase("https://titantime100-development.mendixcloud.com", p), "https://titantime100-development.mendixcloud.com");
  assert.throws(() => resolveDevBase("https://titantime100.mendixcloud.com", p), /REFUSED/);
  assert.throws(() => resolveDevBase(undefined, {}), /NO-DEV-URL/);
  assert.throws(() => resolveDevBase(undefined, { screenDemo: { dev: { url: "https://titantime100.mendixcloud.com" } }, cloud: { subdomain: "titantime100" } }), /production/);
  assert.throws(() => resolveDevBase(undefined, { screenDemo: { dev: { url: "http://x-dev.mendixcloud.com" } } }), /https/);
  assert.throws(() => resolveDevBase(undefined, { screenDemo: { dev: { url: "https://localhost:8080" } } }), /this machine/);
  // no cloud.subdomain set, or a custom domain: production can't be ruled out, so refused
  assert.throws(() => resolveDevBase(undefined, { screenDemo: { dev: { url: "https://titantime100.mendixcloud.com" } } }), /may be production/);
  assert.throws(() => resolveDevBase(undefined, { screenDemo: { dev: { url: "https://time.titanconsulting.net" } } }), /may be production/);
  assert.throws(() => resolveDevBase(undefined, { screenDemo: { dev: { url: "https://a.b-dev.mendixcloud.com" } } }), /may be production/);
  assert.equal(resolveDevBase(undefined, { screenDemo: { dev: { url: "https://myapp-accp.mendixcloud.com" } } }), "https://myapp-accp.mendixcloud.com");
});

test("dev: look only, except for the listed change accounts", () => {
  for (const t of ["Approve", "Submit week", "Save", "Delete", "Export to Excel", "Forgot password?", "Reject", "Send",
    "Yes", "Proceed", "Create", "Accept", "Decline", "Update", "Apply", "Close ticket", "Cancel order", "Generate", "Run", "Clock in", "New", "Cancel"]) {
    assert.equal(devClickAllowed(t, "someone", ["manual_pm"]), false, t);
    assert.equal(devClickAllowed(t, "Manual_PM", ["manual_pm"]), true, t);
  }
  for (const t of ["Reports", "Open", "View details", "Next week", "Back", "Search", "Docs", "Show tasks"]) assert.equal(devClickAllowed(t, "someone", []), true, t);
  // no caption (an icon): can't be told apart, refused
  assert.equal(devClickAllowed("", "someone", [], "btnHome"), false);
  assert.equal(devClickAllowed("  ", "someone", []), false);
  // the widget name counts too: an icon labelled only by its name
  assert.equal(devClickAllowed("×", "someone", [], "btnDeleteRow"), false);
  assert.equal(devClickAllowed("Week", "someone", [], "btnApproveWeek"), false);
  assert.equal(devClickAllowed("Next", "someone", [], "btnWeekNext"), true);
  assert.equal(nameWords("btnApproveWeek"), "btn approve week");
  assert.equal(devClickAllowed("Approve", "", []), false);
  assert.ok(CHANGE_WORDS instanceof RegExp);
});
