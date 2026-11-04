// Shared steps for the JJ4784 subtask demos.
import { startDemo } from "file:///C:/Users/Josh/Mendix/WebCoQuote/.claude/skills/screen-demo/scripts/demo-lib.mjs";
import { mkdirSync, renameSync } from "node:fs";

export const FOLDER = "C:/Users/Josh/Desktop/artifacts/recordings/jj4784-subtasks/";
mkdirSync(FOLDER, { recursive: true });

export async function demo(name, body) {
  const d = await startDemo({ name });
  const p = d.page;
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  const h = helpers(d);
  try {
    await body(d, h);
  } catch (e) {
    errors.push("SCRIPT: " + (e.message || e).split("\n")[0]);
  }
  const path = await d.finish();
  const dest = FOLDER + name + ".webm";
  renameSync(path, dest);
  console.log(errors.length ? `FAIL ${name}: ${errors.join(" / ")}` : `ok   ${name}`);
  return dest;
}

export function helpers(d) {
  const p = d.page;
  const opts = ".widget-combobox-item:not(.widget-combobox-menu-header):visible";
  const grid = () => p.locator(".mx-name-dgRFQWorklist");
  return {
    row: (text) => grid().locator("[role=row]", { hasText: text }).first(),
    async type(locator, text) {
      await locator.click();
      await locator.fill("");
      await locator.pressSequentially(text, { delay: 60 });
      await d.wait(900);
    },
    async filter(name, text) {
      await this.type(p.locator(`.mx-name-${name} input`).first(), text);
    },
    async clearFilter(name) {
      await p.locator(`.mx-name-${name} input`).first().fill("");
      await d.wait(900);
    },
    async sortBy(header) {
      await grid().locator(`[role=columnheader][title="${header}"] .column-header`).first().click();
      await d.wait(1200);
    },
    /** Scroll the worklist grid sideways: "right" shows the last columns (Status, Responses Received). */
    async scrollGrid(where = "right") {
      await grid().evaluate((g, where) => {
        for (const el of [g, ...g.querySelectorAll("*")]) {
          if (el.scrollWidth > el.clientWidth + 20) el.scrollLeft = where === "right" ? el.scrollWidth : 0;
        }
      }, where);
      await d.wait(1000);
    },
    async statusFilter(caption) {
      await p.locator(".mx-name-fltStatus").click();
      await d.wait(600);
      await p.locator("[role=option]", { hasText: caption }).first().click();
      await d.wait(1200);
      await p.keyboard.press("Escape");
      await d.wait(400);
    },
    async field(name, text) {
      await this.type(d.modal().locator(`.mx-name-${name} input, .mx-name-${name} textarea`).first(), text);
    },
    async pickNth(name, indexes) {
      await d.modal().locator(`.mx-name-${name} .widget-combobox-input-container`).click();
      await d.wait(600);
      for (const i of indexes) { await p.locator(opts).nth(i).click(); await d.wait(400); }
      await p.keyboard.press("Escape");
      await d.modal().locator(".modal-header").click().catch(() => {});
      await d.wait(500);
    },
    async sendMethod(caption) {
      await d.modal().locator(".mx-name-rbSendMethod label", { hasText: caption }).click();
      await d.wait(800);
    },
    /** Create new RFQ from the worklist: quote, line indexes, vendor text (or first), method. Leaves the result message open. */
    async newRequest({ quote = "31877", lines = [0], vendor, method = "Send to purchasing" } = {}) {
      await d.click("btnCreateRFQ");
      await d.pick("cbQuote", quote);
      await this.pickNth("cbQuoteLines", lines);
      await d.pick("cbVendors", vendor);
      await this.sendMethod(method);
      await d.click("btnSendRFQRequest", { inModal: true });
    },
  };
}
