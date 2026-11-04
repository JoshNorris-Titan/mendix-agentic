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
