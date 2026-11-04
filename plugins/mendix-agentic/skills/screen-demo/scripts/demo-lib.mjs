// screen-demo helpers: record the local Mendix app in a headless browser to a captioned .webm.
// Import from a per-demo script in $CLAUDE_JOB_DIR/tmp, as a file:/// URL:
//   import { startDemo } from "file:///<plugin root>/skills/screen-demo/scripts/demo-lib.mjs";
//   const d = await startDemo({ ticket: "orx-12", name: "rolea-approve-order" });
//   await d.signIn("RoleA", "Signed in as a team member");
//   await d.click("btnApprove"); await d.caption("Approve the order"); await d.wait(3000);
//   console.log(await d.finish());   // signs out, saves, prints the .webm path
//
// Seats: an unlicensed local run allows 5 sessions at once, and a browser that closes without
// signing out keeps its session until it times out (measured on 11.15, Ameristar Orion X,
// 2026-10-22). So every sign-in here is paired with a sign-out, finish() signs out even after a
// failed step, and roles switch in the same browser.
// Password: MX_TEST_PASSWORD when set, otherwise <workspace>/.claude/state/test-account-password
// (generated at setup, gitignored; the same value as the private Core.CONST_TestAccountPassword).
// Never printed, logged or captioned.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { findWorkspace, readProject, resolveBase, checkName, recordingsDir, loadChromium } from "./lib/env.mjs";

/** The Core 996 OneAccountPerRole account for a user role. */
export const emailFor = (role, n = 1) => `${String(role).toLowerCase()}.${n}@example.invalid`;

// The top popup, or the page itself when no popup is open. Lazy, so it is decided at each use.
export const MODAL_OR_PAGE = ":is(.modal-dialog, body:not(:has(.modal-dialog)))";
const OPTION = ".widget-combobox-item:not(.widget-combobox-menu-header):visible";
const quoted = (s) => JSON.stringify(String(s));

/** Selectors the grid and form helpers use; pure, so they can be tested. */
export const selectors = {
  scope: (name) => (name ? `.mx-name-${name}` : "body"),
  filterInput: (name) => `.mx-name-${name} input`,
  columnHeader: (header) => `[role=columnheader][title=${quoted(header)}] .column-header`,
  comboOpen: (name) => `.mx-name-${name} .widget-combobox-input-container`,
  option: OPTION,
  radioLabel: (name) => `.mx-name-${name} label`,
  listOption: "[role=option]",
};

export async function startDemo({ ticket, name, base, width = 1440, height = 900, slowMo = 150 }) {
  checkName("name", name);
  const root = findWorkspace();
  const project = readProject(root);
  base = resolveBase(base, project);
  const outDir = recordingsDir(project, ticket);
  const raw = `${outDir}raw-${name}\\`;
  mkdirSync(raw, { recursive: true });

  const chromium = loadChromium(root);
  const browser = await chromium.launch({ slowMo });
  const ctx = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: raw, size: { width, height } } });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e).split("\n")[0]));
  let signedIn = false;
  let current = "";

  const wait = (ms) => p.waitForTimeout(ms);
  const modal = () => p.locator(MODAL_OR_PAGE).last();

  /** Wait for the client to finish: no progress bar or blocking underlay, then a short pause. */
  async function settle(pause = 600) {
    await p.waitForFunction(() => !document.querySelector(".mx-progress, .mx-underlay"), null, { timeout: 15000 }).catch(() => {});
    await wait(pause);
  }

  function paint(t) {
    return p.evaluate((t) => {
      let el = document.getElementById("__demo_caption");
      if (!t) { el?.remove(); return; }
      if (!el) {
        el = document.createElement("div");
        el.id = "__demo_caption";
        Object.assign(el.style, {
          position: "fixed", left: "50%", bottom: "28px", transform: "translateX(-50%)", zIndex: 2147483647,
          background: "rgba(20,20,20,0.88)", color: "#fff", font: "600 20px/1.35 Segoe UI, sans-serif",
          padding: "12px 22px", borderRadius: "8px", maxWidth: "1100px", textAlign: "center", pointerEvents: "none",
        });
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, t).catch(() => {});
  }
  // A full page load (sign-in, sign-out, go) wipes the bar; put the current caption back.
  p.on("load", () => { if (current) paint(current); });

  /** Show (or replace) the caption bar; "" hides it. */
  async function caption(text) { current = text; await paint(text); }

  /** Navigate to a path on the app, settle, optionally caption. */
  async function go(path, text) {
    await p.goto(base + path);
    await settle(1200);
    if (text !== undefined) await caption(text);
  }

  /** Sign in on the app's sign-in page as a role's test account (or { email }). */
  async function signIn(role, text, { email = emailFor(role) } = {}) {
    const pwFile = root ? `${root}/.claude/state/test-account-password` : null;
    const password = process.env.MX_TEST_PASSWORD || (pwFile && existsSync(pwFile) ? readFileSync(pwFile, "utf8").trim() : "");
    if (!password) throw new Error("NO-PASSWORD: set MX_TEST_PASSWORD or write .claude/state/test-account-password (the local value of Core.CONST_TestAccountPassword).");
    if (signedIn) await signOut();
    const attempt = async () => {
      await p.goto(base + "/login.html");
      await p.fill("#usernameInput", email);
      await p.fill("#passwordInput", password);
      await p.click("#loginButton");
      await p.waitForURL((u) => !u.pathname.endsWith("/login.html"), { timeout: 15000 }).catch(() => {});
    };
    await attempt();
    // Just after a start the page is served before the runtime takes sign-ins: no message, no
    // redirect. One retry covers it; a "Sign in failed." message is not retried.
    if (p.url().endsWith("/login.html") && !(await p.locator("#loginMessage").innerText().catch(() => "")).trim()) {
      await wait(5000);
      await attempt();
    }
    if (p.url().endsWith("/login.html")) {
      throw new Error(`SIGN-IN FAILED as ${email}: the account is not seeded (Core 996 OneAccountPerRole), the password is wrong, or 5 sessions are already open (restart the local app).`);
    }
    signedIn = true;
    await settle(1500);
    if (text !== undefined) await caption(text);
  }

  /** Sign out, which gives the session back. */
  async function signOut() {
    if (!signedIn) return;
    await p.evaluate(() => window.mx?.logout()).catch(() => {});
    await p.waitForURL((u) => u.pathname.endsWith("/login.html"), { timeout: 10000 }).catch(() => {});
    signedIn = false;
  }

  /** Click a widget by its Mendix name (`mx-name-<name>`), inside the top popup when inModal. */
  async function click(name, { inModal = false, pause = 900 } = {}) {
    await (inModal ? modal() : p).locator(`.mx-name-${name}`).first().click();
    await settle(pause);
  }

  /** Type into a text box or text area by widget name, visibly. */
  async function type(name, text, { inModal = false } = {}) {
    const box = (inModal ? modal() : p).locator(`.mx-name-${name} input, .mx-name-${name} textarea`).first();
    await box.click();
    await box.fill("");
    await box.pressSequentially(text, { delay: 60 });
    await settle(500);
  }

  /** Pick an option in a Combo box (single or multi). hasText narrows the option; omitted = first. */
  async function pick(name, hasText, { inModal = true } = {}) {
    const scope = inModal ? modal() : p;
    await scope.locator(selectors.comboOpen(name)).click();
    await wait(700);
    await (hasText ? p.locator(OPTION, { hasText }) : p.locator(OPTION)).first().click();
    await wait(600);
    // A multi-select menu stays open on Escape; clicking the popup header closes it.
    await p.keyboard.press("Escape");
    if (inModal && await p.locator(".modal-dialog").count()) await modal().locator(".modal-header").click({ timeout: 2000 }).catch(() => {});
    await settle(400);
  }

  /** Pick the nth options (0-based) of a multi-select Combo box. */
  async function pickNth(name, indexes, { inModal = true } = {}) {
    await (inModal ? modal() : p).locator(selectors.comboOpen(name)).click();
    await wait(600);
    for (const i of [].concat(indexes)) { await p.locator(OPTION).nth(i).click(); await wait(400); }
    await p.keyboard.press("Escape");
    if (inModal && await p.locator(".modal-dialog").count()) await modal().locator(".modal-header").click({ timeout: 2000 }).catch(() => {});
    await settle(400);
  }

  /** Pick a Radio buttons option by its caption. */
  async function radio(name, text, { inModal = true } = {}) {
    await (inModal ? modal() : p).locator(selectors.radioLabel(name), { hasText: text }).first().click();
    await settle(600);
  }

  /** Type into a Data grid 2 header filter by its widget name. */
  async function filter(name, text) {
    const box = p.locator(selectors.filterInput(name)).first();
    await box.click();
    await box.fill("");
    await box.pressSequentially(text, { delay: 60 });
    await settle(900);
  }

  /** Clear a header filter. */
  async function clearFilter(name) {
    await p.locator(selectors.filterInput(name)).first().fill("");
    await settle(900);
  }

  /** Sort a Data grid 2 by a column header's caption, in the grid named `grid` (else the first match). */
  async function sortBy(header, { grid } = {}) {
    await p.locator(selectors.scope(grid)).locator(selectors.columnHeader(header)).first().click();
    await settle(1200);
  }

  /** Pick a value in a drop-down filter whose options are [role=option] (a status filter). */
  async function statusFilter(name, text) {
    await p.locator(`.mx-name-${name}`).first().click();
    await wait(600);
    await p.locator(selectors.listOption, { hasText: text }).first().click();
    await wait(1200);
    await p.keyboard.press("Escape");
    await settle(400);
  }

  /** Double-click a Data grid 2 row (opens its popup). */
  async function dbl(row) {
    await row.click();
    await wait(250);
    await row.dblclick().catch(() => {});
    await settle(1200);
  }

  /** Dismiss a message box (Information / Warning) by its OK button, if one is open. */
  async function ok() {
    await p.locator(".modal-dialog button", { hasText: "OK" }).last().click().catch(() => {});
    await settle(600);
  }

  /** Sign out, close the browser, save <recordings>/<project>/<ticket>/<name>.webm. Returns path and page errors. */
  async function finish() {
    await signOut();
    const video = p.video();
    await ctx.close();
    await browser.close();
    const dest = `${outDir}${name}.webm`;
    rmSync(dest, { force: true });
    renameSync(await video.path(), dest);
    rmSync(raw, { recursive: true, force: true });
    return errors.length ? `${dest}\nPAGE ERRORS: ${errors.join(" / ")}` : dest;
  }

  /** Run the demo body; always signs out and saves, even when a step throws. */
  async function run(body) {
    let failed = null;
    try { await body(); } catch (e) { failed = String(e.message || e).split("\n")[0]; }
    const out = await finish();
    if (failed) throw new Error(`STEP FAILED: ${failed}\nPartial video: ${out}`);
    return out;
  }

  return { page: p, base, outDir, wait, settle, modal, caption, go, signIn, signOut, click, type, pick, pickNth, radio, filter, clearFilter, sortBy, statusFilter, dbl, ok, finish, run };
}
