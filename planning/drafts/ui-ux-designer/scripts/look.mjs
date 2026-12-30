// Takes pictures of every design on a built design page, so they can be checked before anyone else sees them.
//
//   node look.mjs <design.html> <out folder>      (build-page.mjs runs this itself)
//
// Each design (and today's screen) is opened by itself in a hidden browser, with the app's theme. It's pictured as it opens, then
// after each thing that can be clicked, up to 12 pictures each, then at the end of each of its "tries" (typing, clicking and checking).
// The finished page is pictured too. "look" lines are the pictures that must be looked at; "picture" lines are the rest. Reads the page; writes only the pictures. Needs Node 22+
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

// Finds what a try's step names: a selector, or the words on or labelling something the person can see. Exact words win.
const FIND = `(q, typing) => {
  const say = (t) => (t || "").replace(/\\s+/g, " ").trim().toLowerCase(), want = say(q), seen = (e) => e.getClientRects().length > 0;
  let hits = []; try { hits = [...document.querySelectorAll(q)].filter(seen); } catch {}
  if (typing) hits = hits.filter((e) => e.matches("input,textarea,select,[contenteditable]"));
  if (hits.length) return hits[0];
  const names = (e) => [e.getAttribute("aria-label"), e.id && (document.querySelector('label[for="' + CSS.escape(e.id) + '"]') || {}).textContent, (e.closest("label") || {}).textContent, (e.getAttribute("aria-labelledby") || "").split(" ").map((i) => (document.getElementById(i) || {}).textContent || "").join(" "), e.placeholder, e.title, typing ? "" : e.innerText].map(say).filter(Boolean);
  const all = [...document.querySelectorAll(typing ? "input,textarea,select,[contenteditable]" : "button,a,input,label,summary,option,[role],[tabindex],[data-ux-open],[data-ux-toggle],[data-ux-close],li,.td,.tr")].filter(seen);
  const top = [...document.querySelectorAll("[data-ux-popup]")].filter((p) => !p.hidden).pop(), order = top ? [...all.filter((e) => top.contains(e)), ...all.filter((e) => !top.contains(e))] : all;
  return order.find((e) => names(e).includes(want)) || order.filter((e) => names(e).some((x) => x.includes(want))).sort((a, b) => a.innerText.length - b.innerText.length)[0] || null; }`;
// Whether the words are somewhere the person can see, in a field or on the screen.
const SHOWS = (t) => `(() => { const say = (x) => x.replace(/\s+/g, " ").toLowerCase(), want = say(${JSON.stringify(t)}).trim();
  return say(document.body.innerText).includes(want) || [...document.querySelectorAll("input,textarea,select")].some((e) => e.getClientRects().length && say(e.matches("select") ? (e.selectedOptions[0] || {}).text || "" : e.value).includes(want)); })()`;
const KEYS = { Enter: [13, "\r"], Escape: [27], Tab: [9], Space: [32, " "], Backspace: [8], Delete: [46], ArrowUp: [38], ArrowDown: [40], ArrowLeft: [37], ArrowRight: [39], Home: [36], End: [35] };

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
  const popups = `[...document.querySelectorAll("[data-ux-popup]:not([hidden]),.mx-window")].filter((e) => e.getClientRects().length).map((e) => e.id || e.className).join()`;
  let popupsAtFirst = null;
  const seenPopups = new Set();
  const save = async (s) => {
    const out = path.join(outDir, `${job.key}-${++shots}.png`);
    fs.writeFileSync(out, await picture());
    const up = await ev(popups), newPopup = popupsAtFirst !== null && up && up !== popupsAtFirst && !seenPopups.has(up);
    if (popupsAtFirst === null) popupsAtFirst = up;
    seenPopups.add(up);
    lines.push(`${!s.names.length || newPopup ? "look   " : "picture"} ${job.name}, ${s.names.length ? `after clicking ${s.names.map((x) => `"${x}"`).join(", then ")}` : "as it opens"}: ${path.resolve(out)}`);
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
  // The design's own tries: type, click, press a key, and check what shows.
  for (const [i, t] of (job.tries || []).entries()) {
    const name = `${job.name}, trying "${t.name || `try ${i + 1}`}"`;
    await open([]);
    let bad = "";
    for (const [j, s] of t.steps.entries()) {
      const wrong = (m) => { bad = `step ${j + 1}: ${m}`; };
      if (s.expect || s.gone) {
        const want = !!s.expect, text = s.expect || s.gone;
        let ok = false;
        for (let k = 0; k < 15 && !ok; k++) { ok = (await ev(SHOWS(text))) === want; if (!ok) await wait(100); }
        if (!ok) wrong(want ? `"${text}" isn't showing` : `"${text}" is still showing`);
      } else if (s.press) {
        const [code, text] = KEYS[s.press] || [];
        if (!code) wrong(`can't press "${s.press}"; it can press ${Object.keys(KEYS).join(", ")}`);
        else for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: s.press === "Space" ? " " : s.press, code: s.press, windowsVirtualKeyCode: code, ...(type === "keyDown" && text ? { text } : {}) }, sessionId);
      } else if (s.click) {
        const got = await ev(`(() => { const e = (${FIND})(${JSON.stringify(s.click)}, false); if (!e) return "none"; if (e.disabled || e.getAttribute("aria-disabled") === "true") return "off"; if (e.focus) e.focus(); e.click(); return ""; })()`);
        if (got) wrong(got === "none" ? `nothing to click called "${s.click}"` : `"${s.click}" can't be clicked: it's switched off`);
      } else {
        const got = await ev(`(() => { const e = (${FIND})(${JSON.stringify(s.type)}, true), t = ${JSON.stringify(s.text)}; if (!e) return "none"; if (e.disabled || e.readOnly) return "off"; e.focus();
          const tell = () => ["input", "change"].forEach((n) => e.dispatchEvent(new Event(n, { bubbles: true })));
          if (e.matches("select")) { const o = [...e.options].find((x) => x.text.trim().toLowerCase() === t.trim().toLowerCase()); if (!o) return "option"; e.value = o.value; tell(); return "done"; }
          if (/^(date|time|month|week|datetime-local|color|range)$/.test(e.type)) { e.value = t; tell(); return "done"; }
          if (e.select) e.select(); window.__typed = e; return ""; })()`);
        if (got && got !== "done") wrong(got === "none" ? `nothing to type in called "${s.type}"` : got === "option" ? `"${s.type}" has no choice "${s.text}"` : `"${s.type}" can't be typed in`);
        else if (!got) {
          if (s.text) await send("Input.insertText", { text: s.text }, sessionId);
          else await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 }, sessionId);
          await ev(`["keyup", "change"].forEach((n) => window.__typed.dispatchEvent(n === "keyup" ? new KeyboardEvent(n, { bubbles: true }) : new Event(n, { bubbles: true })))`);
        }
      }
      await wait(120);
      const broke = await ev("window.__uxerr || ''");
      if (!bad && broke && broke !== err) wrong(`a script error: ${broke}`);
      if (bad) break;
    }
    const out = path.join(outDir, `${job.key}-try${i + 1}.png`);
    fs.writeFileSync(out, await picture());
    lines.push(`${bad ? `failed  ${name}, ${bad}.` : `passed  ${name}.`}`, `look    ${name}, as it ended: ${path.resolve(out)}`);
  }
  if (dead.length) lines.push(`note    ${job.name}: clicking did nothing: ${dead.join(", ")}`);
  if (untried.length) lines.push(`note    ${job.name}: stopped at ${MAX} pictures; not tried: ${untried.join(", ")}`);
  await send("Target.closeTarget", { targetId });
  return lines;
}

// The page as the person gets it: one picture a tab, with whatever is showing first.
async function lookAtPage() {
  const lines = [], { targetId } = await send("Target.createTarget", { url: "about:blank", newWindow: true });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true }, sessionId); // drawn as if in front, whatever else is open
  const ev = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId)).result.value;
  const size = (height) => send("Emulation.setDeviceMetricsOverride", { width: 1280, height, deviceScaleFactor: 1, mobile: false }, sessionId);
  await size(900);
  await send("Page.navigate", { url: pathToFileURL(path.resolve(inPath)).href }, sessionId);
  const ready = `document.readyState === "complete" && [...document.querySelectorAll(".frame-slot iframe")].filter((f) => f.getClientRects().length).every((f) => f.dataset.themed) && document.querySelectorAll(".frame-slot iframe").length > 0`;
  for (let i = 0; i < 100 && !(await ev(ready)); i++) await wait(100);
  for (const [i, c] of data.components.entries()) {
    if (data.components.length > 1) await ev(`document.getElementById("tab-${c.key}").click()`);
    await wait(700);
    const h = await ev("Math.ceil(document.querySelector('main').getBoundingClientRect().height)");
    await size(Math.min(6000, Math.max(900, h))); // a browser leaves the part of a design that was off screen unpainted until it has had time to draw it
    const shoot = async () => Buffer.from((await send("Page.captureScreenshot", { format: "png" }, sessionId)).data, "base64");
    await wait(500);
    await shoot(); // taking one makes it draw the rest
    await wait(900);
    const out = path.join(outDir, `page-${i + 1}.png`);
    fs.writeFileSync(out, await shoot());
    lines.push(`look    the finished page${c.name ? `, ${c.name} tab` : ""}: ${path.resolve(out)}`);
    const cut = await ev(`[...document.querySelectorAll(".frame-wrap")].filter((w) => w.clientWidth && w.scrollWidth > w.clientWidth + 1).length + (document.documentElement.scrollWidth > innerWidth + 1 ? 1 : 0)`);
    if (cut) lines.push(`failed  the finished page${c.name ? `, ${c.name} tab` : ""}: something is cut off at the side`);
    await size(900);
  }
  await send("Target.closeTarget", { targetId });
  return lines;
}

let bad = false;
try {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/^(t\d+-[\w-]+-(try)?\d+|page-\d+)\.png$/.test(f)) fs.rmSync(path.join(outDir, f)); // the last build's
  const portFile = path.join(tmp, "profile", "DevToolsActivePort");
  for (let i = 0; i < 100 && started && !fs.existsSync(portFile); i++) await wait(150);
  await wait(100);
  if (!started || !fs.existsSync(portFile)) throw new Error("the browser didn't start");
  const [port, where] = fs.readFileSync(portFile, "utf8").trim().split(/\r?\n/);
  ws = new WebSocket(`ws://127.0.0.1:${port}${where}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error("couldn't talk to the browser")); });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m); } };
  const results = [];
  const whole = lookAtPage().catch((e) => [`failed  couldn't look at the finished page: ${e.message}`]);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(TOGETHER, jobs.length) }, async () => {
    while (next < jobs.length) { const i = next++; results[i] = await look(jobs[i]).catch((e) => [`failed  ${jobs[i].name}: couldn't look: ${e.message}`]); }
  }));
  for (const l of [...results.flat(), ...(await whole)]) { console.log(l); if (l.startsWith("failed")) bad = true; }
} catch (e) { console.log(`failed  couldn't look: ${e.message}`); bad = true; }
try { if (ws) await send("Browser.close"); } catch { /* it closes below */ }
await wait(400);
browser.kill();
try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch { console.log(`note    couldn't remove the temporary folder ${tmp}`); }
process.exit(bad ? 1 : 0);
