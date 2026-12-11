// screen-demo helpers: record the app in a headless browser to a captioned .webm. What is recorded is the
// project's screenDemo.target: "app" the local run after the work (the default), or "deployed"
// a deployed development, sandbox or test environment. startDemo({ target }) overrides it for one recording.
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
// Deployed: signIn(username, caption, { password }) on the environment's own sign-in page (the fields are
// settings), the password from the caller or the env variable screenDemo.deployed.passwordEnv names. Look, don't
// change: click() refuses a control that reads like a change (Approve, Submit, Save, ...) unless the account signed
// in is one of screenDemo.deployed.changeAccounts. Never click through d.page there; it bypasses that check.
// Start (SPB-151): finish() cuts the video so it opens where the first sign-in finished, not on the sign-in page.
// d.mark() moves the start to now (before or after that); startDemo({ cutSignIn: false }) keeps the sign-in.
// A later sign-in (switching people) stays in.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { cutStart } from "./trim.mjs";
import {
  findWorkspace, readProject, resolveBase, stateAppUrl, resolveDeployedBase, deployedSettings, chooseTarget,
  checkName, recordingsDir, loadChromium, deployedClickAllowed,
} from "./lib/env.mjs";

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

export async function startDemo({ ticket, name, base, target, width = 1440, height = 900, slowMo = 150, cutSignIn = true }) {
  checkName("name", name);
  const root = findWorkspace();
  const project = readProject(root);
  target = chooseTarget(target, project);
  const dev = target === "deployed";
  const devSet = deployedSettings(project);
  base = dev ? resolveDeployedBase(base, project) : resolveBase(base, project, process.env, stateAppUrl(root));
  const outDir = recordingsDir(project, ticket);
  const chromium = loadChromium(root);
  const raw = `${outDir}raw-${name}\\`;

  let browser, ctx, p;
  try {
    mkdirSync(raw, { recursive: true });
    browser = await chromium.launch({ slowMo });
    ctx = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: raw, size: { width, height } } });
    p = await ctx.newPage();
  } catch (e) {
    await browser?.close().catch(() => {});
    throw e;
  }
  // The video starts with the page; seconds since then, for the cut.
  const t0 = Date.now();
  const elapsed = () => (Date.now() - t0) / 1000;
  let startAt = null;
  /** Start the finished video here instead of where the first sign-in finished. */
  function mark() { startAt = elapsed(); }
  const signInDone = () => { if (cutSignIn && startAt === null) startAt = elapsed(); };
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e).split("\n")[0]));
  let signedIn = false;
  let account = "";
  let current = "";
  let tabOn = false;

  const wait = (ms) => p.waitForTimeout(ms);
  const modal = () => p.locator(MODAL_OR_PAGE).last();

  /** Wait for the page: the app clears its progress bar and underlay. Then a short pause. */
  async function settle(pause = 600) {
    await p.waitForFunction(() => !document.querySelector(".mx-progress, .mx-underlay"), null, { timeout: dev ? 20000 : 15000 }).catch(() => {});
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
  // Headless recordings have no browser frame: draw the tab (the page's own icon and title) over the page.
  function paintTab(on) {
    return p.evaluate((on) => {
      if (!on) { document.getElementById("__demo_tab")?.remove(); clearInterval(window.__demoTabTimer); return; }
      const draw = () => {
        const links = [...document.querySelectorAll("link[rel*=icon]")];
        const icon = (links.find((l) => /svg/.test(l.href)) || links[0])?.href || "";
        let el = document.getElementById("__demo_tab");
        if (!el) {
          el = document.createElement("div");
          el.id = "__demo_tab";
          Object.assign(el.style, {
            position: "fixed", top: "70px", left: "50%", transform: "translateX(-50%)", zIndex: 2147483646, pointerEvents: "none",
            background: "#dee1e6", padding: "10px 12px 0", borderRadius: "10px", boxShadow: "0 6px 24px rgba(0,0,0,.25)", font: "15px Segoe UI, sans-serif",
          });
          const row = document.createElement("div");
          Object.assign(row.style, { display: "flex", alignItems: "center", gap: "10px", background: "#fff", borderRadius: "8px 8px 0 0", padding: "10px 18px", minWidth: "320px" });
          const img = document.createElement("img");
          Object.assign(img.style, { width: "20px", height: "20px" });
          const title = document.createElement("span");
          title.style.color = "#202124";
          const x = document.createElement("span");
          Object.assign(x.style, { marginLeft: "auto", color: "#5f6368" });
          x.textContent = "✕";
          row.append(img, title, x);
          el.appendChild(row);
          document.body.appendChild(el);
        }
        const [img, title] = el.firstChild.children;
        if (icon) { if (img.src !== icon) img.src = icon; img.style.visibility = "visible"; } else img.style.visibility = "hidden";
        title.textContent = document.title;
      };
      draw();
      clearInterval(window.__demoTabTimer);
      window.__demoTabTimer = setInterval(draw, 500);
    }, on).catch(() => {});
  }
  // A full page load (sign-in, sign-out, go) wipes the bar and the tab; put them back.
  p.on("load", () => { if (current) paint(current); if (tabOn) paintTab(true); });

  /** Draw the browser tab (the page's icon and title) over the page, kept current until tab(false). Say so in a caption. */
  async function tab(on = true) { tabOn = on; await paintTab(on); }

  /** Show (or replace) the caption bar; "" hides it. */
  async function caption(text) { current = text; await paint(text); }

  /** Navigate to a path, settle, optionally caption. Sign in with signIn() first. */
  async function go(path, text, opts = {}) {
    if (opts.user || opts.role || opts.case) throw new Error("go's { user, role, case } were for the retired mirror; sign in with signIn().");
    await p.goto(new URL(base + path).href);
    await settle(1200);
    if (text !== undefined) await caption(text);
  }

  /** Deployed: sign in on the environment's own sign-in page (fields from screenDemo.deployed), typing the username visibly. */
  async function signInDev(username, text, { password } = {}) {
    const envName = devSet.passwordEnv || "MX_DEV_PASSWORD";
    password = password || process.env[envName];
    if (!password) throw new Error(`NO-PASSWORD: pass { password } from the caller or set ${envName}; never a caption.`);
    if (signedIn) await signOut();
    const button = devSet.signInButton || "#loginButton";
    await p.goto(base + (devSet.signInPath || "/login.html"));
    await p.waitForSelector(button, { timeout: 30000 });
    await settle(800);
    if (current) await paint(current);
    if (tabOn) await paintTab(true);
    const user = p.locator(devSet.usernameField || "#usernameInput").first();
    await user.click();
    await user.fill("");
    await user.pressSequentially(username, { delay: 80 });
    await p.locator(devSet.passwordField || "#passwordInput").first().fill(password);
    await wait(600);
    await p.locator(button).first().click();
    await p.waitForFunction((b) => !document.querySelector(b), button, { timeout: 15000 }).catch(() => {});
    await settle(1500);
    if ((await p.locator(button).count()) > 0) throw new Error(`SIGN-IN FAILED as ${username} on the deployed environment.`);
    signedIn = true;
    account = username;
    if (current) await paint(current);
    if (tabOn) await paintTab(true);
    if (text !== undefined) await caption(text);
    signInDone();
  }

  /**
   * Sign in. App: as a role's test account (or { email }). Deployed: as a username, with { password } or the env
   * variable screenDemo.deployed.passwordEnv names.
   */
  async function signIn(who, text, opts = {}) {
    if (dev) return signInDev(who, text, opts);
    const role = who;
    const { email = emailFor(role) } = opts;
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
    account = email;
    await settle(1500);
    if (text !== undefined) await caption(text);
    signInDone();
  }

  /** Sign out, which gives the session back. */
  async function signOut() {
    if (!signedIn) return;
    await p.evaluate(() => window.mx?.logout()).catch(() => {});
    if (dev) await p.waitForSelector(devSet.signInButton || "#loginButton", { timeout: 15000 }).catch(() => {});
    else await p.waitForURL((u) => u.pathname.endsWith("/login.html"), { timeout: 10000 }).catch(() => {});
    signedIn = false;
    account = "";
  }

  /** Click a widget by its Mendix name (`mx-name-<name>`), inside the top popup when inModal. Deployed: look only (see the top). */
  async function click(name, { inModal = false, pause = 900 } = {}) {
    const el = (inModal ? modal() : p).locator(`.mx-name-${name}`).first();
    if (dev) {
      const text = await el.evaluate((n) => [n.innerText, n.getAttribute("aria-label"), n.title, n.value].filter(Boolean).join(" ")).catch(() => "");
      if (!deployedClickAllowed(text, account, devSet.changeAccounts, name)) {
        throw new Error(`LOOK-ONLY: "${text.trim() || "(no caption)"}" (${name}) may change data on the deployed environment, and ${account || "nobody signed in"} is not in screenDemo.deployed.changeAccounts. Navigate with go() instead, or leave the step out.`);
      }
    }
    await el.click();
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
    // Deployed, a box with more than one button is a question (a confirmation), not a message: look only.
    if (dev && (await p.locator(".modal-dialog").last().locator(".modal-footer button").count().catch(() => 0)) > 1
        && !deployedClickAllowed("", account, devSet.changeAccounts)) {
      throw new Error("LOOK-ONLY: the open box asks a question on the deployed environment; answering it may change data.");
    }
    await p.locator(".modal-dialog button", { hasText: "OK" }).last().click().catch(() => {});
    await settle(600);
  }

  /**
   * Sign out, close the browser, save <recordings>/<project>/<ticket>/<name>.webm, cut to the start (the first
   * sign-in, or mark()). Returns the path, then a NOT CUT line if the cut failed (the uncut video is kept), then page errors.
   */
  async function finish() {
    const video = p.video();
    try {
      await signOut().catch(() => {});
      await ctx.close();
    } finally {
      await browser.close().catch(() => {});
    }
    const dest = `${outDir}${name}.webm`;
    rmSync(dest, { force: true });
    renameSync(await video.path(), dest);
    rmSync(raw, { recursive: true, force: true });
    const lines = [dest];
    if (startAt > 0.5) {
      try { cutStart(dest, startAt); } catch (e) {
        const why = String(e.stderr || "").trim().split("\n").pop() || String(e.message || e).split("\n")[0];
        lines.push(`NOT CUT (the video still opens on the sign-in): ${why}`);
      }
    }
    if (errors.length) lines.push(`PAGE ERRORS: ${errors.join(" / ")}`);
    return lines.join("\n");
  }

  /** Run the demo body; always signs out and saves, even when a step throws. */
  async function run(body) {
    let failed = null;
    try { await body(); } catch (e) { failed = String(e.message || e).split("\n")[0]; }
    const out = await finish();
    if (failed) throw new Error(`STEP FAILED: ${failed}\nPartial video: ${out}`);
    return out;
  }

  return { page: p, base, target, outDir, wait, settle, modal, caption, tab, mark, go, signIn, signOut, click, type, pick, pickNth, radio, filter, clearFilter, sortBy, statusFilter, dbl, ok, finish, run };
}
