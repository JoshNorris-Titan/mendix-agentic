// Takes pictures of every design on a built design page, so they can be checked before anyone else sees them.
//
//   node look.mjs <design.html> <out folder>      (build-page.mjs runs this itself)
//
// Each design (and today's screen) is opened by itself in a hidden browser, with the app's theme. It's pictured as it opens, then
// after each thing that can be clicked, up to 12 pictures each. Reads the page; writes only the pictures. Needs Node 22+
// and Chrome, Edge or Brave.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const MAX = 12, TOGETHER = 4;
const [inPath, outDir] = process.argv.slice(2);
if (!inPath || !outDir) { console.error("usage: node look.mjs <design.html> <out folder>"); process.exit(2); }
const stop = (m) => { console.log(`failed  ${m}`); process.exit(1); };
if (typeof WebSocket === "undefined") stop("couldn't look: this needs Node 22 or later");

let html;
try { html = fs.readFileSync(inPath, "utf8"); } catch (e) { stop(`read ${inPath}: ${e.message}`); }
const block = (id) => (html.match(new RegExp(`<script type="[^"]*" id="${id}">([\\s\\S]*?)</script>`)) || [])[1];
if (!block("ux-data")) stop(`${inPath} isn't a page made by build-page.mjs`);
const data = JSON.parse(block("ux-data")), theme = block("ux-theme"), fonts = JSON.parse(block("ux-fonts"));
const jobs = data.components.flatMap((c) => (c.today ? [c.today] : []).concat(c.designs).map((d) => ({
  ...d, name: `${c.name ? `${c.name}, ` : ""}${d === c.today ? "today's screen" : `design ${d.id}`}`,
})));

const env = process.env;
const exe = (process.platform === "win32"
  ? [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(Boolean).flatMap((r) => ["Google/Chrome/Application/chrome.exe",
    "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"].map((p) => path.join(r, p)))
  : process.platform === "darwin"
    ? ["Google Chrome", "Microsoft Edge", "Brave Browser"].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`)
    : ["google-chrome", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"].map((n) => `/usr/bin/${n}`)).find((p) => fs.existsSync(p));
if (!exe) stop("couldn't look: no Chrome, Edge or Brave found on this computer");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "design-look-"));
const browser = spawn(exe, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${path.join(tmp, "profile")}`, "about:blank"], { stdio: "ignore" });
let started = true;
browser.on("error", () => { started = false; });

let ws, n = 0;
const waiting = new Map();
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++n, timer = setTimeout(() => { waiting.delete(id); rej(new Error(`${method} timed out`)); }, 20000);
  waiting.set(id, (m) => { clearTimeout(timer); m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result); });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

const CAN = 'button,a[href="#"],[role=button],[role=tab],[data-ux-open],[data-ux-toggle],.mx-groupbox-collapsible>.mx-groupbox-header,.widget-combobox-input-container,.widget-combobox-item:not(.widget-combobox-item-selected)';
// Runs in the design: numbers each thing that can be clicked. The same button on every row counts once.
const LIST = `(() => { const seen = new Set(), out = [];
  document.querySelectorAll('${CAN}').forEach((e, i) => {
    if (!e.getClientRects().length || e.disabled || e.closest('[data-ux-close]') || (e.closest('.widget-combobox-menu') && !e.matches('.widget-combobox-item')) || e.matches('.close')) return;
    if (e.matches('[role=tab][aria-selected=true]') || (e.closest('.widget-combobox-input-container') && !e.matches('.widget-combobox-input-container'))) return;
    const box = e.closest('.form-group'), name = e.matches('.widget-combobox-item') ? 'a choice in ' + (box && box.querySelector('label') || { textContent: 'the list' }).textContent.trim() : (e.getAttribute('aria-label') || (e.matches('.widget-combobox-input-container') && box && box.querySelector('label') || e).textContent || e.title || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    const pop = e.closest('[data-ux-popup]'), key = [e.tagName, e.className, name, e.dataset.uxOpen, e.dataset.uxToggle, pop && pop.id].join('|'); if (seen.has(key)) return; seen.add(key);
    out.push({ i, key, name: name || 'a button with no name' }); });
  return out; })()`;
const CLICK = (i) => `document.querySelectorAll('${CAN}')[${i}].click()`;

// What the design shows right now; a closed pop-up counts as nothing, whatever is in it.
const STATE = `(() => { const c = document.getElementById("ux-root").cloneNode(true);
  c.querySelectorAll("[data-ux-popup][hidden]").forEach((p) => p.replaceChildren());
  const typed = [...document.querySelectorAll("#ux-root input,#ux-root select,#ux-root textarea")].map((e) => e.type === "checkbox" || e.type === "radio" ? e.checked : e.value);
  return c.innerHTML + JSON.stringify(typed); })()`;

async function look(job) {
  const lines = [], file = path.join(tmp, `${job.key}.html`), width = job.width === "auto" ? 1024 : job.width;
  fs.writeFileSync(file, job.html);
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split("\n")[0] || r.exceptionDetails.text);
    return r.result.value;
  };
  const size = (height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
  const open = async (clicks) => {
    await size(Math.max(job.minHeight, 700));
    await send("Page.navigate", { url: pathToFileURL(file).href }, sessionId);
    for (let i = 0; i < 100 && !(await ev(`document.readyState === "complete" && !!document.getElementById("ux-root") && location.href.endsWith(${JSON.stringify(path.basename(file))})`).catch(() => false)); i++) await wait(50);
    // the page around a design normally hands it the theme; here the design is its own page
    await ev(`postMessage(${JSON.stringify({ ux: 1, type: "theme", css: theme, fonts })}, "*"); postMessage({ ux: 1, type: "mark", on: false }, "*"); document.head.insertAdjacentHTML("beforeend", "<style>*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}</style>"); new Promise((r) => setTimeout(r, 120)).then(() => document.fonts.ready).then(() => 1)`);
    for (const i of clicks) { await ev(CLICK(i)); await wait(120); }
  };
  const picture = async () => {
    const h = await ev(`Math.ceil(Math.max(document.getElementById("ux-root").getBoundingClientRect().height, ...[...document.querySelectorAll(".mx-window,.modal-dialog,.widget-combobox-menu")].map((e) => e.getBoundingClientRect().bottom + 24)))`);
    if (h > 6000) lines.push(`note    ${job.name}: too tall for one picture; its last ${h - 6000}px aren't shown`);
    await size(Math.min(6000, Math.max(job.minHeight, h)));
    await wait(120);
    return Buffer.from((await send("Page.captureScreenshot", { format: "png" }, sessionId)).data, "base64");
  };
  const seen = new Set(), tried = new Set(), queue = [{ clicks: [], names: [] }], dead = [];
  let shots = 0;
  const save = async (s) => {
    const out = path.join(outDir, `${job.key}-${++shots}.png`);
    fs.writeFileSync(out, await picture());
    lines.push(`picture ${job.name}, ${s.names.length ? `after clicking ${s.names.map((x) => `"${x}"`).join(", then ")}` : "as it opens"}: ${path.resolve(out)}`);
    const wide = await ev(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth`);
    if (wide > 1) lines.push(`note    ${job.name}: ${wide}px wider than its frame in that picture`);
  };
  // Each state in the queue is one that has its picture; try everything in it that hasn't been tried yet.
  await open([]);
  const err = await ev("window.__uxerr || ''");
  if (err) lines.push(`failed  ${job.name}: its script has an error: ${err}`);
  seen.add(await ev(STATE));
  await save(queue[0]);
  const untried = [];
  while (queue.length) {
    const s = queue.shift();
    let fresh = true;
    await open(s.clicks);
    const here = await ev(STATE);
    for (const t of await ev(LIST)) {
      if (tried.has(t.key)) continue;
      tried.add(t.key);
      if (shots >= MAX) { untried.push(t.name); continue; }
      if (!fresh) await open(s.clicks), fresh = true;
      await ev(CLICK(t.i));
      await wait(60);
      const now = await ev(STATE), broke = await ev("window.__uxerr || ''");
      if (broke && broke !== err) lines.push(`failed  ${job.name}: clicking "${t.name}" hit a script error: ${broke}`);
      if (now === here) { dead.push(t.name); continue; }
      fresh = false;
      if (seen.has(now)) continue;
      seen.add(now);
      const next = { clicks: [...s.clicks, t.i], names: [...s.names, t.name] };
      await save(next);
      queue.push(next);
    }
  }
  if (dead.length) lines.push(`note    ${job.name}: clicking did nothing: ${dead.join(", ")}`);
  if (untried.length) lines.push(`note    ${job.name}: stopped at ${MAX} pictures; not tried: ${untried.join(", ")}`);
  await send("Target.closeTarget", { targetId });
  return lines;
}

let bad = false;
try {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/^t\d+-[\w-]+-\d+\.png$/.test(f)) fs.rmSync(path.join(outDir, f)); // the last build's
  const portFile = path.join(tmp, "profile", "DevToolsActivePort");
  for (let i = 0; i < 100 && started && !fs.existsSync(portFile); i++) await wait(150);
  await wait(100);
  if (!started || !fs.existsSync(portFile)) throw new Error("the browser didn't start");
  const [port, where] = fs.readFileSync(portFile, "utf8").trim().split(/\r?\n/);
  ws = new WebSocket(`ws://127.0.0.1:${port}${where}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error("couldn't talk to the browser")); });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m); } };
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(TOGETHER, jobs.length) }, async () => {
    while (next < jobs.length) { const i = next++; results[i] = await look(jobs[i]).catch((e) => [`failed  ${jobs[i].name}: couldn't look: ${e.message}`]); }
  }));
  for (const l of results.flat()) { console.log(l); if (l.startsWith("failed")) bad = true; }
} catch (e) { console.log(`failed  couldn't look: ${e.message}`); bad = true; }
try { if (ws) await send("Browser.close"); } catch { /* it closes below */ }
await wait(400);
browser.kill();
try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch { console.log(`note    couldn't remove the temporary folder ${tmp}`); }
process.exit(bad ? 1 : 0);
