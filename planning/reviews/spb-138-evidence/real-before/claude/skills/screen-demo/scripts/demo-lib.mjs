// screen-demo helpers: record a headless browser session to a .webm with on-screen captions.
// Import from a per-demo script kept in $CLAUDE_JOB_DIR/tmp:
//   import { startDemo } from "file:///C:/Users/Josh/Mendix/WebCoQuote/.claude/skills/screen-demo/scripts/demo-lib.mjs";
//   const d = await startDemo({ name: "jj4784-71-step1-purchasing" });
//   await d.go("/SalesQuotation/Homepage?role=SalesAssociate", "Signed in as a salesperson");
//   ... d.caption / d.click / d.pick / d.dbl / d.wait ...
//   console.log(await d.finish());   // prints the saved .webm path
import { createRequire } from "node:module";
import { mkdirSync, renameSync, rmSync } from "node:fs";

const require = createRequire("C:/Users/Josh/Mendix/WebCoQuote/ui/package.json");
const { chromium } = require("playwright");

export const OUT_DIR = "C:/Users/Josh/Desktop/artifacts/recordings/";

export async function startDemo({ name, base = "http://localhost:5180", width = 1440, height = 900, slowMo = 150 }) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`demo name must be kebab-case: ${name}`);
  const raw = `${OUT_DIR}raw-${name}/`;
  mkdirSync(raw, { recursive: true });
  const browser = await chromium.launch({ slowMo });
  const ctx = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: raw, size: { width, height } } });
  const p = await ctx.newPage();
  const wait = (ms) => p.waitForTimeout(ms);
  const modal = () => p.locator(".modal-dialog").last();

  /** Show (or replace) the caption bar at the bottom of the screen. Re-call after every navigation. */
  async function caption(text) {
    await p.evaluate((t) => {
      let el = document.getElementById("__demo_caption");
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
    }, text);
  }

  /** Navigate (path relative to base), wait for render, optionally caption. */
  async function go(path, text) {
    await p.goto(base + path);
    await wait(1500);
    if (text) await caption(text);
  }

  /** Click a widget by its Mendix name (`mx-name-<name>`), inside the top popup when inModal. */
  async function click(name, { inModal = false, pause = 1500 } = {}) {
    await (inModal ? modal() : p).locator(`.mx-name-${name}`).first().click();
    await wait(pause);
  }

  /** Pick an option in a Combo box (single or multi). hasText narrows the option; omitted = first option. */
  async function pick(name, hasText) {
    await modal().locator(`.mx-name-${name} .widget-combobox-input-container`).click();
    await wait(700);
    const sel = ".widget-combobox-item:not(.widget-combobox-menu-header):visible";
    await (hasText ? p.locator(sel, { hasText }) : p.locator(sel)).first().click();
    await wait(600);
    // A multi-select menu stays open on Escape; clicking the popup header closes it.
    await p.keyboard.press("Escape");
    await modal().locator(".modal-header").click().catch(() => {});
    await wait(600);
  }

  /** Double-click a Data grid 2 row (opens its popup). */
  async function dbl(row) {
    await row.click();
    await wait(250);
    await row.dblclick().catch(() => {});
    await wait(1500);
  }

  /** Dismiss a message box (Information / Warning) by its OK button, if one is open. */
  async function ok() {
    await p.locator(".modal-dialog button", { hasText: "OK" }).last().click().catch(() => {});
    await wait(800);
  }

  /** Close the browser and save the video as <OUT_DIR><name>.webm. Returns the path. */
  async function finish() {
    const video = p.video();
    await ctx.close();
    await browser.close();
    const dest = `${OUT_DIR}${name}.webm`;
    rmSync(dest, { force: true });
    renameSync(await video.path(), dest);
    rmSync(raw, { recursive: true, force: true });
    return dest;
  }

  return { page: p, wait, modal, caption, go, click, pick, dbl, ok, finish };
}
