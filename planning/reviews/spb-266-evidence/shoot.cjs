// node shoot.cjs <dir>  — screenshots and click checks of the two sample Gate 1 pages
const { chromium } = require("C:/Users/Josh/node_modules/playwright");
const path = require("path");
const dir = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const out = {};
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => { if (!/^(file|data|about|blob):/.test(r.url())) requests.push(r.url()); });

  // visible change
  await page.goto("file:///" + path.join(dir, "sample-visible.html").replace(/\\/g, "/"));
  await page.waitForTimeout(1500);
  const fa = page.frameLocator('iframe[title^="Design A"]');
  out.themeInFrame = await fa.locator("#g1-theme").count();
  out.bodyFont = await fa.locator("body").evaluate((b) => getComputedStyle(b).fontFamily);
  out.btnBg = await fa.locator(".mx-name-btnConfirm").first().evaluate((b) => getComputedStyle(b).backgroundColor);
  out.chromeFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  out.chromeBtnClassLeak = await page.evaluate(() => getComputedStyle(document.getElementById("copy")).backgroundColor);
  out.frameHeights = await page.$$eval("iframe", (fs) => fs.map((f) => f.style.height));
  await page.screenshot({ path: path.join(dir, "sample-visible.png"), fullPage: true });
  // clicks: combo box filter, popup, tabs
  await fa.locator(".widget-combobox-input-container").click();
  out.menuOpen = await fa.locator(".widget-combobox-menu").evaluate((m) => !m.classList.contains("widget-combobox-menu-hidden"));
  await fa.locator(".widget-combobox-item", { hasText: "Inactive" }).click();
  out.rowsShownAfterFilter = await fa.locator(".widget-datagrid-grid-body .tr").evaluateAll((rs) => rs.filter((r) => r.style.display !== "none").length);
  out.caption = await fa.locator(".widget-combobox-caption-text").textContent();
  await fa.locator(".widget-combobox-input-container").click();
  await fa.locator(".widget-combobox-item", { hasText: "All" }).click();
  await fa.locator(".mx-name-btnDeactivate").first().click();
  await page.waitForTimeout(300);
  out.popupShown = await fa.locator("#confirm").evaluate((p) => !p.hidden);
  out.popupWho = await fa.locator(".g1-who").textContent();
  await page.locator('iframe[title^="Design A"]').scrollIntoViewIfNeeded();
  await page.locator('iframe[title^="Design A"]').screenshot({ path: path.join(dir, "sample-visible-popup.png") });
  await fa.locator(".mx-name-btnConfirm").click();
  out.popupClosed = await fa.locator("#confirm").evaluate((p) => p.hidden);
  out.firstRowStatus = await fa.locator(".widget-badge").first().textContent();
  const fb = page.frameLocator('iframe[title^="Design B"]');
  await fb.locator(".mx-name-tabInactive").click();
  out.tabBActive = await fb.locator("#tc-p1").evaluate((p) => p.classList.contains("active"));
  // answers
  await page.locator('input[name="design"][value="B"]').check();
  await page.locator('[data-design-note="B"]').fill("Put the counts in brackets");
  await page.locator('[data-q-note="Q1"]').fill("Sales managers only in Tulsa");
  await page.locator('input[name="q-1"][value="Not sure, ticket it"]').check();
  await page.locator("#notes").fill("Looks good");
  await page.locator("#copy").click();
  await page.waitForTimeout(200);
  out.status = await page.locator("#status").textContent();
  out.clipboard = await page.evaluate(() => navigator.clipboard.readText()).catch((e) => "read failed: " + e);

  // phone width + dark theme
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  const pp = await phone.newPage();
  await pp.goto("file:///" + path.join(dir, "sample-visible.html").replace(/\\/g, "/"));
  await pp.waitForTimeout(1200);
  out.phoneScrollWidth = await pp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  out.darkBg = await pp.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await pp.screenshot({ path: path.join(dir, "sample-visible-phone-dark.png"), fullPage: false });

  // background change
  await page.goto("file:///" + path.join(dir, "sample-background.html").replace(/\\/g, "/"));
  await page.waitForTimeout(500);
  out.bgIframes = await page.locator("iframe").count();
  out.bgApproval = await page.locator('input[name="approval"]').evaluateAll((xs) => xs.map((x) => x.value + (x.checked ? " (checked)" : "")));
  await page.screenshot({ path: path.join(dir, "sample-background.png"), fullPage: true });
  out.errors = errors;
  out.remoteRequests = [...new Set(requests.map((u) => new URL(u).host))];
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
