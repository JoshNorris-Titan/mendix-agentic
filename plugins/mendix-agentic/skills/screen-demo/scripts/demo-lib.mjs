// screen-demo helpers: record the app in a headless browser to a captioned .webm. What is recorded is the
// project's screenDemo.target: "app" the local run after the work (the default), or "deployed"
// a deployed development, sandbox or test environment. startDemo({ target }) overrides it for one recording.
// Import from a per-demo script in $CLAUDE_JOB_DIR/tmp, as a file:/// URL:
//   import { startDemo } from "file:///<plugin root>/skills/screen-demo/scripts/demo-lib.mjs";
//   const d = await startDemo({ ticket: "orx-12", name: "rolea-approve-order" });
//   console.log(await d.run(async () => {
//     await d.signIn("RoleA", "Signed in as a team member");
//     await d.say("Approve the order"); await d.click("btnApprove");
//   }));   // signs out, saves, cuts, checks; prints the .webm path and what the checks found
//
// Kinds (SPB-160): "proof" (default) shows Josh a ticket's change; "demo" shows stakeholders a feature; "tutorial"
// teaches the people who use the app one task. Demo and tutorial need no ticket, take a title and end card, are
// saved where they can be shared, and get an MP4 copy.
//
// Seats: an unlicensed local run allows 5 sessions at once, and a browser that closes without
// signing out keeps its session until it times out (measured on 11.15, Ameristar Orion X,
// 2026-10-22). So every sign-in here is paired with a sign-out, finish() signs out even after a
// failed step (and on Ctrl-C), and roles switch in the same browser.
// Password: MX_TEST_PASSWORD when set, otherwise <workspace>/.claude/state/test-account-password
// (generated at setup, gitignored; the same value as the private Core.CONST_TestAccountPassword).
// Never printed, logged or captioned.
// Deployed: signIn(username, caption, { password }) on the environment's own sign-in page (the fields are
// settings), the password from the caller or the env variable screenDemo.deployed.passwordEnv names. Look, don't
// change (SPB-169), unless the account signed in is one of screenDemo.deployed.changeAccounts (never on production):
// the app's save and delete requests are refused at the network (a commit, a delete, a microflow whose name reads as
// a change) and the run fails with LOOK-ONLY; click() also refuses a control that reads like a change (Approve,
// Approved, Paid, Save, ...), and type(), pick() and radio() a widget whose name does. A bare Close or Cancel goes
// ahead; "Close ticket", "Cancel order" don't. Mendix 10/11 call microflows by operation id only (SPB-185): such a
// call goes ahead only while a click, pick or page load that passed those checks is acting (never after typing); what
// the microflow then does on the server can't be seen from the browser, so the word check is what guards it.
// Production (SPB-171): only with screenDemo.deployed.production: true; always look only, and the name checks
// (screenDemo.mustNotAppear, the ON SCREEN scan) run there and nowhere else.
// Start (SPB-151): finish() cuts the video so it opens where the first sign-in finished, not on the sign-in page.
// d.mark() moves the start to now (before or after that); startDemo({ cutSignIn: false }) keeps the sign-in.
// A later sign-in (switching people) stays in. End (SPB-162): the video ends where the steps ended, before the
// sign-out.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cutRange } from "./trim.mjs";
import {
  findWorkspace, readProject, resolveBase, stateAppUrl, resolveDeployedBase, deployedSettings, chooseTarget,
  checkName, loadChromium, deployedClickAllowed, isProduction, xasChange, readsAsChange, nameWords,
} from "./lib/env.mjs";
import {
  chooseKind, frameFor, outputDir, plainText, holdFor, captionSide, cuesFrom, toVtt, chaptersVtt, stepsMarkdown,
  parseMasks, testDataIn, analyseFrames, checkLines, parseMustNotAppear, mustNotAppearIn, teachingLines,
} from "./lib/present.mjs";
import { INSPECT_LAUNCH, openVideo, greyFrames, contactSheet } from "./lib/inspect.mjs";
import { ensureFullFfmpeg, findFullFfmpeg } from "./lib/ffmpeg.mjs";
import { finishMp4, cuesToVtt } from "./lib/media.mjs";
import { startScreencast, encodeFrames, flashLag, cardLag, startLagOf, recorderDrift, framesBetween } from "./lib/capture.mjs";

/**
 * For the suite's tests only: cutRange (so a test can make the cut fail), startScreencast (so a test can make the
 * screencast fail and see the fallback), and routeTo, an address on this machine
 * that a deployed environment's requests are answered from (the stand-in app), so the deployed paths can be tested
 * without signing in anywhere real. routeTo is refused unless it is this machine.
 */
export const testHooks = { cutRange, routeTo: null, startScreencast, lastLag: null, lastLagAt: null, lastCardAt: null, lastFlashLag: null, lastEndLag: null, afterCardDrawn: null };

/**
 * The title card's hold after the browser drew it (SPB-211), when its answer reached Node lateMs after: sleep what is
 * left of holdMs, and when nothing is left, start the video shiftMs after the draw, so the card is holdMs in the cut
 * either way. Pure.
 */
export function cardHold(holdMs, lateMs) {
  const late = Math.max(0, lateMs);
  return { sleepMs: Math.max(0, holdMs - late), shiftMs: Math.max(0, late - holdMs) };
}

/** The Core 996 OneAccountPerRole account for a user role. */
export const emailFor = (role, n = 1) => `${String(role).toLowerCase()}.${n}@example.invalid`;

// The top popup, or the page itself when no popup is open. Lazy, so it is decided at each use.
export const MODAL_OR_PAGE = ":is(.modal-dialog, body:not(:has(.modal-dialog)))";
const OPTION = ".widget-combobox-item:not(.widget-combobox-menu-header):visible";
const quoted = (s) => JSON.stringify(String(s));
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Text matching exactly (trimmed, any case), or the RegExp itself. */
export const exactText = (t) => (t instanceof RegExp ? t : new RegExp(`^\\s*${escapeRe(t)}\\s*$`, "i"));

/** Selectors the grid and form helpers use; pure, so they can be tested. */
export const selectors = {
  scope: (name) => (name ? `.mx-name-${name}` : "body"),
  widget: (name) => `.mx-name-${name}`,
  filterInput: (name) => `.mx-name-${name} input`,
  columnHeader: (header) => `[role=columnheader][title=${quoted(header)}] .column-header`,
  comboOpen: (name) => `.mx-name-${name} .widget-combobox-input-container`,
  option: OPTION,
  radioLabel: (name) => `.mx-name-${name} label`,
  listOption: "[role=option]",
  // Mendix's message box for an error, and the generic text of an unhandled one
  errorBox: ".mx-dialog-error, .modal-dialog.mx-dialog-error, .modal-dialog:has(.mx-dialog-error)",
};
export const APP_ERROR_TEXT = /An error occurred, please contact your system administrator|An unexpected error occurred/i;

/** A path joined to the app's address, with or without its leading slash. */
export const urlFor = (base, path) => new URL(String(base).replace(/\/+$/, "") + "/" + String(path || "").replace(/^\/+/, "")).href;

// Kept on the page across loads (an init script): the overlays, the hidden clutter, the masks and the caption's
// automatic clearing. Node keeps the state and repaints what must survive a full load.
function pageRuntime(cfg) {
  if (window.__demo) return;
  const ACCENT = "#2f6fdb";
  const css = `
    #__demo_caption{position:fixed;left:50%;transform:translateX(-50%);z-index:2147483647;background:rgba(20,20,20,.9);color:#fff;
      font:600 20px/1.4 "Segoe UI",system-ui,sans-serif;padding:12px 22px;border-radius:10px;max-width:min(1100px,86vw);min-width:min(520px,80vw);
      text-align:center;pointer-events:none;box-shadow:0 6px 24px rgba(0,0,0,.25);transition:top .25s,bottom .25s}
    #__demo_caption.bottom{bottom:28px;top:auto}#__demo_caption.top{top:20px;bottom:auto}
    #__demo_caption b.step{display:inline-block;background:${ACCENT};color:#fff;border-radius:999px;padding:0 10px;margin-right:10px;font-size:.85em}
    #__demo_hl{position:fixed;z-index:2147483645;pointer-events:none;border:3px solid ${ACCENT};border-radius:8px;transition:all .25s;
      box-shadow:0 0 0 4px rgba(47,111,219,.25)}
    #__demo_hl.spot{box-shadow:0 0 0 4px rgba(47,111,219,.35),0 0 0 9999px rgba(0,0,0,.45)}
    #__demo_hl span{position:absolute;left:0;white-space:nowrap;background:${ACCENT};color:#fff;font:600 16px "Segoe UI",sans-serif;padding:4px 10px;border-radius:6px}
    #__demo_ptr{position:fixed;z-index:2147483646;pointer-events:none;width:30px;height:30px;margin:-3px 0 0 -6px;transition:left .5s ease-in-out,top .5s ease-in-out;
      filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
    .__demo_ripple{position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;
      border:3px solid ${ACCENT};background:rgba(47,111,219,.25);animation:__demo_rip .7s ease-out forwards}
    @keyframes __demo_rip{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
    #__demo_card{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
      background:linear-gradient(135deg,#0f2747,#1f4f96);color:#fff;font-family:"Segoe UI",system-ui,sans-serif;text-align:center;padding:40px;
      opacity:0;transition:opacity .4s}
    #__demo_card h1,#__demo_card p,#__demo_card small{color:#fff!important;font-family:"Segoe UI",system-ui,sans-serif!important;text-align:center}
    #__demo_card.on{opacity:1}#__demo_card h1{font-weight:700;font-size:44px;line-height:1.2;margin:0;max-width:80vw}
    #__demo_card p{font-weight:400;font-size:24px;line-height:1.4;margin:0;opacity:.85;max-width:70vw}#__demo_card small{font-weight:600;font-size:14px;letter-spacing:.12em;text-transform:uppercase;opacity:.7}`;
  // the app drawn larger in a larger video (presets): zoom the whole page, overlays included
  // (at document start there is no <html> element yet: set it as soon as there is)
  const applyZoom = () => { if (cfg.zoom && cfg.zoom !== 1 && document.documentElement) document.documentElement.style.zoom = String(cfg.zoom); };
  if (document.documentElement) applyZoom();
  else new MutationObserver((_, o) => { if (document.documentElement) { applyZoom(); o.disconnect(); } }).observe(document, { childList: true });
  const masks = (cfg.masks || []).map((m) => ({ re: new RegExp(m.source, m.flags), to: m.to }));
  const ours = (n) => n && n.closest && n.closest("[id^=__demo_]");
  const maskText = (root) => {
    if (!masks.length || !root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (ours(n.parentElement) || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentElement?.tagName)) continue;
      let t = n.nodeValue, u = t;
      for (const m of masks) u = u.replace(m.re, m.to);
      if (u !== t) n.nodeValue = u;
    }
    maskFields(root);
  };
  // SPB-171: inputs and text areas (not the one being typed in, never a password), tooltips, placeholders,
  // aria-labels, alt text and the page title (which the drawn tab shows)
  const maskStr = (t) => { let u = String(t); for (const m of masks) u = u.replace(m.re, m.to); return u; };
  const ATTRS = ["title", "placeholder", "aria-label", "alt"];
  const maskFields = (root) => {
    if (!masks.length || !root) return;
    const all = (q) => [...(root.matches?.(q) ? [root] : []), ...(root.querySelectorAll ? root.querySelectorAll(q) : [])];
    for (const el of all("input, textarea")) {
      if (ours(el) || el === document.activeElement || el.type === "password") continue;
      const u = maskStr(el.value);
      if (u !== el.value) el.value = u;
    }
    for (const el of all("[title], [placeholder], [aria-label], [alt]")) {
      if (ours(el)) continue;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (v) { const u = maskStr(v); if (u !== v) el.setAttribute(a, u); }
      }
    }
    if (document.title) { const u = maskStr(document.title); if (u !== document.title) document.title = u; }
  };
  const boot = () => {
    if (!document.getElementById("__demo_style")) {
      const st = document.createElement("style");
      st.id = "__demo_style";
      // one rule per selector, so a bad one is skipped (and reported) without turning off the others (SPB-172)
      const good = [], bad = [];
      for (const s of cfg.hide || []) { try { document.querySelector(s); good.push(s); } catch { bad.push(s); } }
      st.textContent = css + good.map((s) => `\n${s}{display:none!important}`).join("");
      if (bad.length) try { window.__demoEvent?.({ type: "badHide", bad }); } catch {}
      (document.head || document.documentElement).appendChild(st);
    }
    if (masks.length && document.body) {
      maskText(document.body);
      // only the nodes that changed, and with the observer off while writing: our own writes never come back to it
      const mo = new MutationObserver((list) => {
        mo.disconnect();
        try {
          for (const r of list) {
            if (r.type === "characterData") maskText(r.target.parentElement);
            else for (const n of r.addedNodes) maskText(n.nodeType === 1 ? n : n.parentElement);
          }
        } finally { mo.observe(document.body, { childList: true, subtree: true, characterData: true }); }
      });
      mo.observe(document.body, { childList: true, subtree: true, characterData: true });
      // a value, an attribute or the title the app sets later (no text changes to see): look again, often
      setInterval(() => maskFields(document.documentElement), 200);
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  // Under the page zoom, a menu the app places itself (Mendix's combo box: position fixed, left/top/width from the
  // input's on-screen rectangle) lands zoom times too far: on-screen pixels, scaled again. Put such pixel values back
  // into the page's own pixels as the app writes them; what was put back is remembered so it is never done twice.
  if (cfg.zoom && cfg.zoom !== 1) {
    const PROPS = ["left", "top", "right", "bottom", "width", "min-width", "max-width", "max-height"];
    const fixed = new WeakMap();
    const unzoom = (el) => {
      if (!(el instanceof HTMLElement) || ours(el) || el.style.position !== "fixed") return;
      // placed by script: both left and top written in px (a fixed bar or toast styled by the theme is left alone)
      const placed = (k) => /^-?[\d.]+px$/.test(el.style.getPropertyValue(k));
      if (!(placed("left") && placed("top")) && !fixed.has(el)) return;
      const was = fixed.get(el) || {};
      const now = {};
      let changed = false;
      for (const k of PROPS) {
        const v = el.style.getPropertyValue(k);
        if (!/^-?[\d.]+px$/.test(v)) continue;
        if (was[k] === v) { now[k] = v; continue; }   // still the value put back last time
        const back = `${parseFloat(v) / cfg.zoom}px`;
        el.style.setProperty(k, back, el.style.getPropertyPriority(k));
        now[k] = el.style.getPropertyValue(k); changed = true;   // as the browser stored it (it rounds)
      }
      if (changed || Object.keys(now).length) fixed.set(el, now);
    };
    const watch = () => new MutationObserver((list) => {
      for (const r of list) {
        if (r.type === "attributes") unzoom(r.target);
        else for (const n of r.addedNodes) if (n.nodeType === 1) { unzoom(n); n.querySelectorAll?.("[style*=fixed]").forEach(unzoom); }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
    if (document.body) watch(); else document.addEventListener("DOMContentLoaded", watch);
  }

  const modalCount = () => [...document.querySelectorAll(".modal-dialog")].filter((m) => m.offsetParent !== null || m.getClientRects().length).length;
  // a new page: its address, title, popups, or (a page shown without a new address) its heading (SPB-174)
  const heading = () => {
    const h = [...document.querySelectorAll("h1, h2, .mx-title, .pageheader-title")].find((n) => !ours(n) && !n.closest(".modal-dialog") && (n.offsetParent !== null || n.getClientRects().length));
    return h ? h.textContent.trim().slice(0, 80) : "";
  };
  const sig = () => `${location.pathname}${location.hash}|${document.title}|${modalCount()}|${heading()}`;
  let shownAt = null, pinned = false, hlEl = null, hlTimer = null;
  // getBoundingClientRect gives zoomed (on-screen) pixels; a fixed overlay inside the zoomed page is placed in
  // unzoomed ones, so divide by the zoom (SPB-163's presets zoom the page)
  const z = () => document.documentElement?.currentCSSZoom || Number(document.documentElement?.style.zoom) || 1;
  const cap = () => document.getElementById("__demo_caption");
  setInterval(() => {
    // a caption describes one screen: when the screen changes (a new page, a popup opens or closes) it goes
    if (shownAt !== null && !pinned && cap() && sig() !== shownAt) {
      cap().remove(); shownAt = null;
      try { window.__demoEvent?.({ type: "cleared" }); } catch {}
    }
  }, 200);
  window.__demo = {
    caption(text, { side = "bottom", step = null, pin = false } = {}) {
      let el = cap();
      if (!text) { el?.remove(); shownAt = null; return; }
      if (!el) { el = document.createElement("div"); el.id = "__demo_caption"; document.body.appendChild(el); }
      el.className = side;
      el.textContent = "";
      if (step) { const b = document.createElement("b"); b.className = "step"; b.textContent = `Step ${step}`; el.appendChild(b); }
      el.appendChild(document.createTextNode(text));
      pinned = pin; shownAt = sig();
    },
    side(side) { const el = cap(); if (el) el.className = side; },
    highlight(el, { text = "", spot = false } = {}) {
      document.getElementById("__demo_hl")?.remove(); clearInterval(hlTimer); hlEl = el;
      if (!el) return;
      const box = document.createElement("div"); box.id = "__demo_hl"; if (spot) box.className = "spot";
      if (text) { const s = document.createElement("span"); s.textContent = text; box.appendChild(s); }
      document.body.appendChild(box);
      const place = () => {
        if (!hlEl || !hlEl.isConnected) { box.remove(); clearInterval(hlTimer); return; }
        const k = z(), b = hlEl.getBoundingClientRect(), pad = 6;
        const r = { left: b.left / k, top: b.top / k, width: b.width / k, height: b.height / k };
        Object.assign(box.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
        const s = box.querySelector("span");
        if (s) Object.assign(s.style, r.top > 60 ? { top: "-36px", bottom: "auto" } : { bottom: "-36px", top: "auto" });
      };
      place(); hlTimer = setInterval(place, 120);
    },
    zoom(el, factor = 1.6) {
      const kids = [...document.body.children].filter((k) => !k.id?.startsWith("__demo_"));
      if (!el) { for (const k of kids) { k.style.transform = ""; } setTimeout(() => { for (const k of kids) { k.style.transition = ""; k.style.transformOrigin = ""; } }, 800); return; }
      const q = z(), r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      // never so far that the element itself leaves the screen
      // (innerWidth and the rect are both in on-screen pixels, page zoom included)
      factor = Math.min(factor, (innerWidth * 0.9) / r.width, (innerHeight * 0.9) / r.height);
      if (!(factor > 1.05)) return false;
      for (const k of kids) {
        const kr = k.getBoundingClientRect();
        k.style.transition = "transform .7s ease-in-out";
        k.style.transformOrigin = `${(cx - kr.left) / q}px ${(cy - kr.top) / q}px`;
        k.style.transform = `scale(${factor})`;
      }
      return factor;
    },
    // The pointer: glides to the middle of el (from where it last was), and with click, a ripple there.
    pointTo(el, { click = false, from = null } = {}) {
      const k = z(), b = el.getBoundingClientRect();
      const x = (b.left + b.width / 2) / k, y = (b.top + b.height / 2) / k;
      let ptr = document.getElementById("__demo_ptr");
      if (!ptr) {
        ptr = document.createElement("div"); ptr.id = "__demo_ptr";
        ptr.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.6-7L4 19z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
        Object.assign(ptr.style, { left: `${from ? from.x : x - 120}px`, top: `${from ? from.y : y + 80}px` });
        document.body.appendChild(ptr);
        ptr.getBoundingClientRect(); // so the move below animates
      }
      Object.assign(ptr.style, { left: `${x}px`, top: `${y}px` });
      if (click) setTimeout(() => {
        const r = document.createElement("div"); r.className = "__demo_ripple"; r.id = "__demo_ripple";
        Object.assign(r.style, { left: `${x}px`, top: `${y}px` });
        document.body.appendChild(r); setTimeout(() => r.remove(), 800);
      }, 480);
      return { x, y };
    },
    // With drawn (the card that opens the video, SPB-211): a promise of { fadeAt, drawn } (Date.now() values): fadeAt
    // one frame after the fade's first frame was drawn (as the flash's marker is timed), drawn once the fade has ended
    // and two more frames have been drawn; at most 3 s, for a fade that never reports its end.
    card({ title = "", subtitle = "", tag = "", instant = false, drawn = false } = {}) {
      document.getElementById("__demo_card")?.remove();
      if (!title && !subtitle) return;
      const c = document.createElement("div"); c.id = "__demo_card";
      if (tag) { const t = document.createElement("small"); t.textContent = tag; c.appendChild(t); }
      const h = document.createElement("h1"); h.textContent = title; c.appendChild(h);
      if (subtitle) { const p = document.createElement("p"); p.textContent = subtitle; c.appendChild(p); }
      // instant (the end card): no fade, so the page never shows through it (SPB-174). endDrawn: when it was drawn,
      // timed as the opening card's drawn is (two frames on), for Playwright's recorder's drift check (SPB-240); not
      // awaited, so the end card's time on the steps' clock is as before
      if (instant) {
        c.style.transition = "none"; c.classList.add("on"); document.body.appendChild(c);
        this.endDrawn = null;
        requestAnimationFrame(() => requestAnimationFrame(() => { this.endDrawn = Date.now(); }));
        return;
      }
      document.body.appendChild(c);
      if (!drawn) { requestAnimationFrame(() => c.classList.add("on")); return; }
      return new Promise((done) => {
        let over = false;
        let fadeAt = 0;
        const end = () => { if (!over) { over = true; requestAnimationFrame(() => requestAnimationFrame(() => done({ fadeAt, drawn: Date.now() }))); } };
        c.addEventListener("transitionend", (e) => { if (e.propertyName === "opacity") end(); });
        requestAnimationFrame(() => { c.classList.add("on"); requestAnimationFrame(() => { fadeAt = Date.now(); }); });
        setTimeout(end, 3000);
      });
    },
    uncard() { const c = document.getElementById("__demo_card"); if (c) { c.classList.remove("on"); setTimeout(() => c.remove(), 450); } },
    text() {
      if (!document.body) return "";
      let t = document.body.innerText;
      for (const o of document.querySelectorAll("[id^=__demo_]")) if (o.innerText) t = t.replace(o.innerText, "");
      return t;
    },
    mask: (t) => (masks.length ? maskStr(t) : String(t)),
    // the text, and what else a screen shows: values, titles, placeholders, aria-labels, alt texts, the page title
    allText() {
      const extra = [document.title];
      for (const el of document.querySelectorAll("input, textarea, select")) if (!ours(el) && el.type !== "password") extra.push(el.value);
      for (const el of document.querySelectorAll("[title], [placeholder], [aria-label], [alt]")) {
        if (ours(el)) continue;
        for (const a of ATTRS) { const v = el.getAttribute(a); if (v) extra.push(v); }
      }
      return { text: this.text(), extra: extra.filter(Boolean).join("\n") };
    },
  };
}

/**
 * A script that imports an old copy of this library (a versioned path copied from an older script) misses later
 * fixes. Installed plugins sit in <cache>/<marketplace>/mendix-agentic/<version>/: name a newer version beside this
 * one, or null. With the starter installed too, Claude Code puts the release's commit on the folder's name
 * (3.5.0-c8a6225ef04e is 3.5.0; hooks/suite-release.mjs plainVersion). Pure apart from reading that folder.
 */
export function olderLibrary(libFile = fileURLToPath(import.meta.url), list = (d) => readdirSync(d)) {
  const root = dirname(dirname(dirname(dirname(libFile))));   // <version>/skills/screen-demo/scripts/demo-lib.mjs
  const mine = basename(root);
  const semver = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9a-f]{12})?$/;
  if (!semver.test(mine)) return null;   // a source checkout, not an installed copy
  const key = (v) => v.split("-")[0].split(".").map(Number).reduce((a, n) => a * 1000 + n, 0);
  let names = [];
  try { names = list(dirname(root)); } catch { return null; }
  const newest = names.filter((n) => semver.test(n)).sort((a, b) => key(b) - key(a))[0];
  return newest && key(newest) > key(mine) ? { mine, newest } : null;
}

export async function startDemo(options = {}) {
  const old = olderLibrary();
  if (old) console.error(`OLD LIBRARY: this script imports mendix-agentic ${old.mine}'s screen-demo; ${old.newest} is installed. Import from that one's folder.`);
  const {
    ticket, name, base: baseIn, target: targetIn, kind: kindIn, folder, preset, device, width, height, zoom: pageZoom,
    slowMo, cutSignIn = true, pointer = true, record = true, timeout = 8000, maxSeconds = 300,
    captionPosition = "auto", hide = [], mask = {}, title, subtitle, end, setup, teardown, mp4, speedUp = true,
  } = options;
  checkName("name", name);
  const kind = chooseKind(kindIn);
  const root = findWorkspace();
  const project = readProject(root);
  const target = chooseTarget(targetIn, project);
  const dev = target === "deployed";
  const devSet = deployedSettings(project);
  const base = dev ? resolveDeployedBase(baseIn, project) : resolveBase(baseIn, project, process.env, stateAppUrl(root));
  const outDir = record ? outputDir({ kind, project, ticket, folder }) : null;
  const frame = frameFor({ kind, preset, device, width, height, zoom: pageZoom });
  const chromium = loadChromium(root);
  const raw = record ? `${outDir}raw-${name}\\` : null;
  const projectSd = project.screenDemo || {};
  const story = kind !== "proof";
  // masks dress a demo or tutorial; a proof shows the app as it is (SPB-171)
  const masks = story ? parseMasks({ ...(projectSd.mask || {}), ...mask }) : [];
  const hidden = [...(projectSd.hide || []), ...[].concat(hide)];
  // production: look only for everyone, and the name checks run there and nowhere else (SPB-171)
  const prod = dev && isProduction(base, project);
  const mustNot = prod ? parseMustNotAppear(projectSd.mustNotAppear) : [];
  const routeTo = dev && testHooks.routeTo ? resolveBase(testHooks.routeTo) : null;

  let browser, ctx, p;
  const events = [];
  const badHides = new Set();   // hide selectors that aren't valid CSS (SPB-172)
  const hideLine = () => `HIDE SKIPPED: ${[...badHides].map(quoted).join(", ")} ${badHides.size > 1 ? "are not valid selectors" : "is not a valid selector"}; the other hide selectors still apply.`;
  const refused = [];        // requests the look-only guard refused (SPB-169)
  // when a step last acted on the page (SPB-185): an unnamed microflow call goes ahead on a look-only run only while a
  // step that passed the change-word check is acting, or within ACTED_WINDOW of it ending (its page and data loading)
  let acting = 0, lastActed = 0;
  const ACTED_WINDOW = 5000;
  // typing licenses no unnamed microflow call: an on-change microflow behind a text box is usually a save (a note,
  // a comment), so one sent while typing (Mendix sends it as the box loses focus) is refused on a look-only run
  let typing = 0;
  const recentlyActed = () => typing === 0 && (acting > 0 || Date.now() - lastActed < ACTED_WINDOW);
  const acted = async (fn) => { acting++; try { return await fn(); } finally { acting--; lastActed = Date.now(); } };
  let signedIn = false, account = "";
  // look only: a deployed environment, unless a change account is signed in; production, always
  const changeAccount = () => !!account && (devSet.changeAccounts || []).map((a) => String(a).toLowerCase()).includes(account.toLowerCase());
  const lookOnlyNow = () => dev && (prod || !changeAccount());

  // Look only (SPB-169): the app's save and delete requests to the app never leave the browser. Tests: a deployed
  // address answered from the stand-in app (testHooks.routeTo).
  async function networkGuard(route) {
    const req = route.request();
    const url = req.url();
    if (req.method() === "POST" && /\/xas\//.test(url) && lookOnlyNow()) {
      const change = xasChange(req.postData(), { recentAction: recentlyActed() });
      if (change) { refused.push(change); return route.abort("blockedbyclient"); }
    }
    if (routeTo && (url === base || url.startsWith(base + "/"))) {
      try {
        const r = await fetch(routeTo + url.slice(base.length), { method: req.method(), headers: await req.allHeaders(), body: req.postDataBuffer() ?? undefined, redirect: "manual" });
        const headers = {};
        r.headers.forEach((v, k) => { if (!["set-cookie", "content-encoding", "content-length"].includes(k)) headers[k] = v; });
        const cookies = r.headers.getSetCookie?.() || [];
        if (cookies.length) headers["set-cookie"] = cookies.join("\n");
        return await route.fulfill({ status: r.status, headers, body: Buffer.from(await r.arrayBuffer()) });
      } catch { return route.abort("failed").catch(() => {}); }
    }
    return route.continue().catch(() => {});
  }
  // A re-run of the same name starts clean (SPB-172), without losing the last good run (review of 2.34.0): its video,
  // step stills and side files are moved aside into .previous-<name>, deleted once this run has saved its video, and
  // put back if it doesn't. Frames a failed encode kept are moved to raw-<name>.kept-<time>, never deleted.
  const previous = `${outDir}.previous-${name}`;
  const lastRun = [`${name}.webm`, `${name}-steps`, `${name}.vtt`, `${name}.chapters.vtt`, `${name}.md`, `${name}.mp4`, `${name}.poster.jpg`, `.checks\\${name}.png`];
  const asidePath = (f) => `${previous}\\${f.replace(/[\\/]/g, "~")}`;
  if (record) {
    if (existsSync(`${outDir}raw-${name}\\frames`)) {
      const kept = `${outDir}raw-${name}.kept-${Date.now()}`;
      try { renameSync(`${outDir}raw-${name}`, kept); process.stderr.write(`KEPT: the last run's unencoded frames are now in ${kept}\n`); } catch {}
    }
    for (const f of [`raw-${name}`, `${name}.uncut.webm`]) { try { rmSync(`${outDir}${f}`, { recursive: true, force: true }); } catch {} }
    try { rmSync(previous, { recursive: true, force: true }); } catch {}
    for (const f of lastRun) {
      if (!existsSync(`${outDir}${f}`)) continue;
      try { mkdirSync(previous, { recursive: true }); renameSync(`${outDir}${f}`, asidePath(f)); } catch {} // a WebM open in a player stays; finish says NOT REPLACED
    }
  }
  /** After the run: the last run's files go once this run saved a video, else come back where they were. */
  function settlePrevious(saved) {
    if (!existsSync(previous)) return;
    if (!saved) {
      for (const f of lastRun) { if (existsSync(asidePath(f)) && !existsSync(`${outDir}${f}`)) { try { renameSync(asidePath(f), `${outDir}${f}`); } catch {} } }
      process.stderr.write(`KEPT: no new video was saved, so the last run's files for ${name} are back in place\n`);
    }
    try { rmSync(previous, { recursive: true, force: true }); } catch {}
  }
  // How the video is captured (SPB-177): "screencast", the browser's own frames encoded by the suite (sharp, and on
  // the same clock as the steps), or "playwright", Playwright's recorder; the fallback when the screencast can't start.
  const capture = options.capture ?? projectSd.capture ?? "screencast";
  // where it came from, for the drift line's advice (SPB-240); "fallback" when the screencast doesn't start
  let captureFrom = options.capture != null
    ? (options.capture === "playwright" && projectSd.capture === "playwright" ? "both" : "option")
    : projectSd.capture != null ? "project" : "default";
  testHooks.lastEndLag = null;
  if (!["screencast", "playwright"].includes(capture)) throw new Error(`REFUSED: capture must be "screencast" or "playwright", not ${capture}.`);
  let cast = null, captureNote = "", markerAt = null, cardAt = null, fadeAt = null, cardStart = null, endCardAt = null;
  // The video starts with the page; seconds since then, for the cut and the subtitle file.
  let t0 = Date.now();
  const elapsed = () => (Date.now() - t0) / 1000;
  const makeContext = async (video) => {
    const c = await browser.newContext({
      viewport: { width: frame.width, height: frame.height }, isMobile: frame.isMobile, hasTouch: frame.hasTouch,
      // a service worker's requests would pass the look-only guard unseen (a Mendix PWA registers one)
      ...(dev ? { serviceWorkers: "block" } : {}),
      ...(video ? { recordVideo: { dir: raw, size: frame.video } } : {}),
    });
    c.setDefaultTimeout(timeout);
    await c.addInitScript(pageRuntime, { hide: hidden, masks, zoom: frame.zoom });
    await c.exposeBinding("__demoEvent", (_src, ev) => {
      if (ev?.type === "badHide") { for (const b of ev.bad || []) badHides.add(String(b)); return; }
      events.push({ ...ev, when: Date.now() });
    });
    if (dev) await c.route("**/*", networkGuard);
    return c;
  };
  try {
    if (raw) mkdirSync(raw, { recursive: true });
    // Playwright's own Ctrl-C handler would close the browser (and exit) before run() signs out: run() handles signals
    browser = await chromium.launch({ slowMo: slowMo ?? (kind === "tutorial" ? 200 : 150), handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
    const useCast = record && capture === "screencast";
    ctx = await makeContext(record && !useCast);
    p = await ctx.newPage();
    t0 = Date.now();
    if (useCast) {
      try {
        cast = await testHooks.startScreencast(ctx, p, { dir: `${raw}frames`, width: frame.video.width, height: frame.video.height, t0 });
      } catch (e) {
        captureFrom = "fallback";
        captureNote = `CAPTURE: the browser's screencast didn't start (${String(e.message || e).split("\n")[0]}); recorded with Playwright's recorder instead.`;
        await ctx.close().catch(() => {});
        ctx = await makeContext(true);
        p = await ctx.newPage();
        t0 = Date.now();
      }
    }
  } catch (e) {
    await browser?.close().catch(() => {});
    throw e;
  }
  let startAt = null, startUrl = "", cardDue = false;
  const log = [];            // { at, text, step } caption changes
  const marks = [];          // { at, title } steps and chapters, for the chapters file
  const steps = [];          // { n, text, still }
  const seen = new Map();    // test-looking text on screen -> first time seen
  const appErrors = [];
  let pageErrors = [];
  p.on("pageerror", (e) => pageErrors.push(String(e).split("\n")[0]));
  // The app's server calls in flight, with when each started. One that hasn't answered in STUCK_MS (a long poll, or
  // an answer the browser never reported) stops counting, so it can't make every later wait run its limit (SPB-172).
  const STUCK_MS = 4000;
  const pending = new Map();
  const xas = (r) => /\/xas\//.test(r.url());
  p.on("request", (r) => { if (xas(r)) pending.set(r, Date.now()); });
  p.on("requestfinished", (r) => { pending.delete(r); });
  p.on("requestfailed", (r) => {
    if (!xas(r)) return;
    pending.delete(r);
    const why = r.failure()?.errorText || "no answer";
    if (!/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/i.test(why)) appError(`a server call failed (${why})`); // aborted: a navigation cancelled it
  });
  const inFlight = () => {
    const now = Date.now();
    for (const [r, at] of pending) if (now - at > STUCK_MS) pending.delete(r);
    return pending.size;
  };
  // What the body is doing, so an app error names the action and step it arrived in, not the one that found it
  // (SPB-172). actions: when each action started, for the checker's uncaptioned stretches (SPB-174).
  let doing = null;
  const actions = [];
  const stepName = () => { const s = steps.find((x) => x.n === currentStep); return s ? `step ${s.n} "${s.text}"` : ""; };
  function begin(what) { doing = { what, step: stepName(), done: false }; actions.push(elapsed()); }
  // the step showing when the error arrived, and the action it came during or after
  const where = () => {
    const step = stepName() || doing?.step;
    const act = doing ? `${doing.done ? "after" : "during"} ${doing.what}` : "before the first action";
    return step ? `${act}, in ${step}` : act;
  };
  function appError(msg) { appErrors.push({ msg, where: where() }); }
  // with no cut, the video starts at the first page, not the blank one before it
  let firstPageAt = null;
  p.on("load", () => { if (firstPageAt === null && !/^about:/.test(p.url())) firstPageAt = elapsed(); });
  p.on("response", (r) => { if (xas(r.request()) && r.status() >= 500) appError(`the server answered ${r.status()}`); });
  let current = "", currentStep = null, pinned = false, side = captionPosition === "top" ? "top" : "bottom";
  let tabOn = false, signOutProblem = "";

  /** Start the finished video here instead of where the first sign-in finished. A title card shows here. */
  let cardShown = false;
  function mark() { startAt = elapsed(); startUrl = p.url(); if (story && title && !cardShown) cardDue = true; }
  // the first sign-in starts the video; with cutSignIn false the sign-in stays in, and the title card still shows
  // after it (SPB-172). A mark() made before it is kept.
  const signInDone = () => {
    if (startAt !== null) return;
    if (cutSignIn) mark();
    else if (story && title && !cardShown) cardDue = true;
  };
  // Playwright's recorder runs a little behind this clock (SPB-172). Before the first sign-in (which is cut off) the
  // page flashes magenta for a moment; finish() finds the flash in the video and moves the cut by how late it was.
  async function flashMarker() {
    if (!record || cast || !cutSignIn || markerAt !== null || startAt !== null) return;
    const ms = await p.evaluate(() => new Promise((done) => {
      const f = document.createElement("div");
      f.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#f0f";
      document.documentElement.appendChild(f);
      requestAnimationFrame(() => requestAnimationFrame(() => { const at = Date.now(); setTimeout(() => { f.remove(); done(at); }, 160); }));
    })).catch(() => null);
    if (ms) markerAt = (ms - t0) / 1000;
  }

  // Stopped (TOO LONG, Ctrl-C, SPB-168): the body's next step throws instead of acting, while finish() signs out and
  // saves. Every helper the body can call checks it before it acts, and a wait ends at once.
  let stopped = "", onStop;
  const stopSignal = new Promise((r) => { onStop = r; });
  function stop(why) { if (!stopped) { stopped = why; onStop(); } }
  function guard() { if (stopped) throw new Error(`STOPPED (${stopped}): nothing more is done on screen`); }
  const sleep = (ms) => p.waitForTimeout(ms);
  async function wait(ms) {
    guard();
    const s = sleep(ms);
    s.catch(() => {});
    await Promise.race([s, stopSignal]);
    guard();
  }
  const modal =() => p.locator(MODAL_OR_PAGE).last();
  const vh = frame.height;

  /** Show the title card when the video has just started (after the first sign-in or mark()). */
  async function flushCard() {
    if (!cardDue) return;
    cardDue = false;
    cardShown = true;
    await card(title, subtitle, { tag: kind === "tutorial" ? "How to" : "What's new", opens: true });
  }

  /** A full-screen card for `seconds` (title and end cards, chapter cards). */
  async function card(cardTitle, cardSubtitle = "", { seconds = 3, tag = "", keep = false, opens = false } = {}) {
    if (!record) return;
    // a card is in the subtitle file too: its words while it is up (SPB-174)
    const words = [plainText(cardTitle), plainText(cardSubtitle)].filter(Boolean).join(" - ");
    drainEvents();
    if (keep) current = ""; // the caption ends where the end card covers it
    // the end card appears at once: a fade would show the page through it at the very end (SPB-174)
    // the title card that opens the video is awaited until the browser has drawn it (SPB-211): on a busy machine that
    // was up to a quarter of a second after the 450 ms the fade was given, and the cut opened on a blank page
    const drawnCard = opens && startAt !== null;
    const shown = await p.evaluate((c) => window.__demo?.card(c), { title: plainText(cardTitle), subtitle: plainText(cardSubtitle), tag, instant: keep, drawn: drawnCard }).catch(() => null);
    const drawn = shown?.drawn;
    if (testHooks.afterCardDrawn) await testHooks.afterCardDrawn();
    // the title card opens the video: it starts once the card has faded in, not on the page before it (unless the
    // sign-in is kept: then the video starts at the first page, and the fade keeps its fixed 450 ms). The card's time
    // in the cut is seconds - 450 ms, as before, whatever the answer's delay: the delay comes out of the hold, and a
    // delay longer than the whole hold moves the video's start later by the excess (cardHold), so a busy machine makes
    // the run longer, never the video. drawn is the browser's Date.now(), on the same machine clock as Node's (as the
    // flash's marker is).
    // (sleep, not wait: the end card is shown by finish(), after a stop too)
    if (opens) {
      if (drawnCard && typeof drawn === "number" && drawn > t0) {
        cardAt = (drawn - t0) / 1000;
        fadeAt = shown.fadeAt > t0 ? (shown.fadeAt - t0) / 1000 : null;
        const h = cardHold(seconds * 1000 - 450, Date.now() - drawn);
        startAt = cardStart = cardAt + h.shiftMs / 1000;
        logCaption(words, startAt);
        await sleep(h.sleepMs);
      } else {
        await sleep(450);
        if (startAt !== null) startAt = elapsed();
        logCaption(words);
        await sleep(Math.max(0, seconds * 1000 - 450));
      }
    }
    else { logCaption(words); await sleep(seconds * 1000); }
    if (keep) return; // the end card stays up: the video ends on it
    logCaption(current);
    await p.evaluate(() => window.__demo?.uncard()).catch(() => {});
    await sleep(450);
  }

  /** A chapter card, and a chapter in the chapters file. */
  async function chapter(chapterTitle, chapterSubtitle = "", { seconds = 2.5 } = {}) {
    await flushCard();
    marks.push({ at: elapsed(), title: plainText(chapterTitle) });
    await card(chapterTitle, chapterSubtitle, { seconds });
  }

  /** Wait for the page: no server call in flight, the progress bar and underlay gone; then a short pause. Stops on an app error. */
  async function settle(pause = 600) {
    await wait(150); // Mendix shows its progress bar after a moment; don't pass before it can appear
    const limit = Date.now() + (dev ? 20000 : 15000);
    while (Date.now() < limit) {
      // .mx-progress only: an underlay also sits behind every open popup, so waiting on it waited out the limit there
      const busy = inFlight() > 0 || await p.evaluate(() => !!document.querySelector(".mx-progress")).catch(() => false);
      if (!busy) break;
      await wait(150);
    }
    await wait(pause);
    await checkErrors();
    if (prod) await scanScreen();
  }

  function lookOnlyError() {
    const r = refused.splice(0);
    return new Error(`LOOK-ONLY: the app tried to change data (${r.join(" / ")}) on the ${prod ? "production" : "deployed"} environment, and ${prod ? "production is always look only" : `${account || "nobody signed in"} is not in screenDemo.deployed.changeAccounts`}; the request was refused. Leave the step out, or use a change account (not on production).`);
  }

  async function checkErrors() {
    if (refused.length) throw lookOnlyError();
    if (appErrors.length) {
      const e = appErrors.splice(0);
      throw new Error(`APP ERROR: ${e.map((x) => x.msg).join(" / ")} (${[...new Set(e.map((x) => x.where))].join("; ")})`);
    }
    const box = await p.evaluate(({ sel, re }) => {
      const r = new RegExp(re, "i");
      const vis = (n) => n && (n.offsetParent !== null || n.getClientRects().length);
      const err = [...document.querySelectorAll(sel)].find(vis);
      if (err) return err.innerText.trim().slice(0, 200);
      const m = [...document.querySelectorAll(".modal-dialog")].filter(vis).find((d) => r.test(d.innerText));
      return m ? m.innerText.trim().slice(0, 200) : "";
    }, { sel: selectors.errorBox, re: APP_ERROR_TEXT.source }).catch(() => "");
    if (box) throw new Error(`APP ERROR: the app showed an error: ${box.replace(/\s+/g, " ")} (${where()})`);
  }

  // Production only (SPB-171): the project's mustNotAppear list over the page's text, its inputs' values, its titles,
  // placeholders, aria-labels and alt texts and the page title (a match stops the run, and no MP4 is made); and for a
  // demo or tutorial, test-looking names and addresses, listed under ON SCREEN.
  const nameHits = [];
  async function scanScreen() {
    const s = await p.evaluate(() => window.__demo?.allText() || { text: "", extra: "" }).catch(() => ({ text: "", extra: "" }));
    if (story) for (const t of testDataIn(s.text)) if (!seen.has(t)) seen.set(t, elapsed());
    const hits = mustNotAppearIn(`${s.text}\n${s.extra}`, mustNot);
    if (hits.length) {
      for (const h of hits) if (!nameHits.includes(h)) nameHits.push(h);
      throw mustNotError();
    }
  }
  const mustNotError = () => new Error(`MUST NOT APPEAR: ${nameHits.map(quoted).join(", ")} on screen on production (screenDemo.mustNotAppear); the run stops and no MP4 is made. Mask or hide it, or leave that screen out.`);

  async function paint() {
    await p.evaluate(({ text, side, step, pin }) => window.__demo?.caption(text, { side, step, pin }), { text: current, side, step: currentStep, pin: pinned }).catch(() => {});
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
        title.textContent = window.__demo?.mask(document.title) ?? document.title;
      };
      draw();
      clearInterval(window.__demoTabTimer);
      window.__demoTabTimer = setInterval(draw, 500);
    }, on).catch(() => {});
  }
  // a page in another process can end the screencast: start it again there
  let lastOrigin = "";
  p.on("framenavigated", (f) => {
    if (f !== p.mainFrame()) return;
    let o = "";
    try { o = new URL(f.url()).origin; } catch {}
    if (cast && lastOrigin && o !== lastOrigin) cast.restart();
    lastOrigin = o;
  });
  // A full page load wipes the overlays. A pinned caption and the tab come back; any other caption described the
  // screen before the load, so it stays gone.
  p.on("load", () => {
    if (current && pinned) paint();
    else if (current) { logCaption(""); current = ""; currentStep = null; }
    if (tabOn) paintTab(true);
  });

  function logCaption(text, at = elapsed()) { log.push({ at, text, step: currentStep }); }
  // the page cleared the caption (the screen changed): log it when it happened, not when Node next looks
  function drainEvents() {
    while (events.length) {
      const ev = events.shift();
      if (ev.type === "cleared" && current) { logCaption("", (ev.when - t0) / 1000); current = ""; }
    }
  }

  /** Draw the browser tab (the page's icon and title) over the page, kept current until tab(false). Say so in a caption. */
  async function tab(on = true) { tabOn = on; await paintTab(on); }

  // A step's still is taken when the step is over (the next caption, or the end): it shows what the step did.
  async function closeStep() {
    if (currentStep === null || !record) return;
    const s = steps.find((x) => x.n === currentStep);
    if (s && !s.still) {
      const dir = `${outDir}${name}-steps\\`;
      mkdirSync(dir, { recursive: true });
      const file = `${String(s.n).padStart(2, "0")}.png`;
      await p.screenshot({ path: dir + file }).then(() => { s.still = `${name}-steps/${file}`; }).catch(() => {});
    }
  }

  /** Show (or replace) the caption; "" hides it. It clears itself when the screen changes, unless { pin: true }. */
  async function caption(text, { pin = false, step = null } = {}) {
    await flushCard();
    // the clearing happened on the page; note it in the log at the right time
    drainEvents();
    if (currentStep !== null && step === null) await closeStep();
    current = plainText(text);
    currentStep = step;
    pinned = pin;
    logCaption(current);
    await paint();
  }

  /** Caption, then hold it as long as it takes to read (about 2.5 words a second). */
  const heldTexts = [];   // captions held for reading time, for the too-long-to-read check (SPB-174)
  async function say(text, { hold, pin } = {}) {
    await caption(text, { pin });
    if (hold === undefined) heldTexts.push(plainText(text));
    await wait(hold ?? holdFor(text));
  }

  /** A numbered step: "Step 2" and its text, held to read, with a still and a line in the step list. */
  async function step(text, { hold } = {}) {
    await flushCard();
    await closeStep();
    const n = steps.length + 1;
    steps.push({ n, text: plainText(text) });
    marks.push({ at: elapsed(), title: `Step ${n}: ${plainText(text)}` });
    await caption(text, { step: n });
    if (hold === undefined) heldTexts.push(plainText(text));
    await wait(hold ?? holdFor(text));
  }

  // The caption goes to the top when the thing being acted on is low on the screen, and back when it isn't.
  // It is also the one wait for the element (SPB-172): NOT FOUND comes within the step's time limit, not after
  // every later call has waited its own; and the side is chosen once the element is scrolled into view.
  async function placeFor(loc, ms = timeout) {
    await loc.waitFor({ state: "visible", timeout: ms });
    // off screen: brought to the middle, so the click, the pointer and the caption's side all see where it ends up
    await loc.evaluate((n) => {
      const r = n.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) n.scrollIntoView({ block: "center", inline: "nearest" });
    }, null, { timeout: 1000 }).catch(() => {});
    if (captionPosition !== "auto" || !current) return;
    const box = await loc.boundingBox({ timeout: 1000 }).catch(() => null);
    const next = captionSide(box, vh, side);
    if (next !== side) { side = next; await p.evaluate((s) => window.__demo?.side(s), side).catch(() => {}); }
  }

  // The drawn pointer (a headless recording has none): glide to the element, and for a click, a ripple as it lands.
  let lastPoint = null;
  async function showPointer(el, click = true) {
    if (!pointer || !record) return;
    const at = await el.evaluate((n, o) => window.__demo?.pointTo(n, o), { click, from: lastPoint }, { timeout: 1000 }).catch(() => null);
    if (at) { lastPoint = at; await wait(click ? 650 : 550); }
  }

  /** The element for a widget name (visible, the nth match) or a Playwright locator as it is. */
  function resolve(targetName, { inModal = false, nth = 0, sub = "" } = {}) {
    if (targetName && typeof targetName === "object" && typeof targetName.click === "function") return targetName;
    const scope = inModal ? modal() : p;
    return scope.locator(`${selectors.widget(targetName)}${sub ? " " + sub : ""}`).filter({ visible: true }).nth(nth);
  }
  const label = (t) => (typeof t === "string" ? t : "the element");
  async function act(t, opts, fn) {
    await flushCard();
    try { guard(); return await acted(fn); } catch (e) {
      if (e?.name === "TimeoutError") {
        // Playwright's call log says why it waited (not visible, covered by another element, ...): keep its last line
        const why = String(e.message || "").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("- ")).pop();
        throw new Error(`NOT FOUND: no visible ${quoted(label(t))}${opts.inModal ? " in the popup" : ""} within ${(opts.timeout ?? timeout) / 1000} s${stepName() ? `, in ${stepName()}` : ""}${why ? ` (${why.slice(2)})` : ""}`);
      }
      throw e;
    }
  }

  /** Navigate to a path (with or without its leading slash), settle, optionally caption. Sign in with signIn() first. */
  async function go(path, text, opts = {}) {
    if (opts.user || opts.role || opts.case) throw new Error("go's { user, role, case } were for the retired mirror; sign in with signIn().");
    await flushCard();
    guard();
    await acted(async () => { await p.goto(urlFor(base, path)); await settle(1200); });
    if (text !== undefined) await caption(text);
  }

  /** Deployed: sign in on the environment's own sign-in page (fields from screenDemo.deployed), typing the username visibly. */
  async function signInDev(username, text, { password } = {}) {
    const envName = devSet.passwordEnv || "MX_DEV_PASSWORD";
    password = password || process.env[envName];
    if (!password) throw new Error(`NO-PASSWORD: pass { password } from the caller or set ${envName}; never a caption.`);
    if (signedIn) await signOut();
    const button = devSet.signInButton || "#loginButton";
    await p.goto(urlFor(base, devSet.signInPath || "/login.html"));
    await p.waitForSelector(button, { timeout: 30000 });
    await flashMarker();
    // a mark() made before the sign-in shows its title card on the sign-in page, and the sign-in stays in (SPB-172)
    await flushCard();
    await settle(800);
    if (current) await paint();
    if (tabOn) await paintTab(true);
    const user = p.locator(devSet.usernameField || "#usernameInput").first();
    await user.click();
    await user.fill("");
    await user.pressSequentially(username, { delay: 80 });
    await p.locator(devSet.passwordField || "#passwordInput").first().fill(password);
    await wait(600);
    guard();
    await p.locator(button).first().click();
    // the credentials are sent: from here a sign-out is owed, whatever happens next (an app error, a stop; SPB-168)
    signedIn = true;
    account = username;
    // the home page's own loading (its on-load microflows) counts as started by this step (SPB-185)
    await acted(async () => {
      await p.waitForFunction((b) => !document.querySelector(b), button, { timeout: 15000 }).catch(() => {});
      await settle(1500);
    });
    if ((await p.locator(button).count()) > 0) { signedIn = false; account = ""; throw new Error(`SIGN-IN FAILED as ${username} on the deployed environment.`); }
    if (finishing) { await signOut().catch(() => {}); throw new Error("STOPPED: the run had already ended"); }
    if (tabOn) await paintTab(true);
    if (text !== undefined) await caption(text);
    signInDone();
    await flushCard();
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
      await p.goto(urlFor(base, "/login.html"));
      await flashMarker();
      await flushCard();
      await p.fill("#usernameInput", email);
      await p.fill("#passwordInput", password);
      guard();
      await p.click("#loginButton");
      // the credentials are sent: from here a sign-out is owed (SPB-168)
      signedIn = true;
      account = email;
      await p.waitForURL((u) => !u.pathname.endsWith("/login.html"), { timeout: 15000 }).catch(() => {});
    };
    await attempt();
    // Just after a start the page is served before the runtime takes sign-ins: no message, no
    // redirect. One retry covers it; a "Sign in failed." message is not retried.
    if (p.url().endsWith("/login.html") && !(await p.locator("#loginMessage").innerText({ timeout: 1000 }).catch(() => "")).trim()) {
      await wait(5000);
      await attempt();
    }
    if (p.url().endsWith("/login.html")) {
      signedIn = false;
      account = "";
      throw new Error(`SIGN-IN FAILED as ${email}: the account is not seeded (Core 996 OneAccountPerRole), the password is wrong, or 5 sessions are already open (restart the local app).`);
    }
    if (finishing) { await signOut().catch(() => {}); throw new Error("STOPPED: the run had already ended"); }
    await settle(1500);
    if (text !== undefined) await caption(text);
    signInDone();
    await flushCard();
  }

  /** Sign out, which gives the session back. Returns false (and finish() reports it) when the sign-in page never came back. */
  async function signOut() {
    if (!signedIn) return true;
    await p.evaluate(() => window.mx?.logout()).catch(() => {});
    let ok = true;
    if (dev) await p.waitForSelector(devSet.signInButton || "#loginButton", { timeout: 15000 }).catch(() => { ok = false; });
    else await p.waitForURL((u) => u.pathname.endsWith("/login.html"), { timeout: 10000 }).catch(() => { ok = false; });
    if (!ok) signOutProblem = `SIGN-OUT: ${account} did not reach the sign-in page; that seat may be held until the session times out.`;
    signedIn = false;
    account = "";
    return ok;
  }

  const whoMayNot = () => (prod ? "production is always look only" : `${account || "nobody signed in"} is not in screenDemo.deployed.changeAccounts`);
  async function lookOnly(el, what) {
    if (!lookOnlyNow()) return;
    const text = await el.evaluate((n) => [n.innerText, n.getAttribute("aria-label"), n.title, n.value].filter(Boolean).join(" ")).catch(() => "");
    if (!deployedClickAllowed(text, account, [], typeof what === "string" ? what : "")) {
      throw new Error(`LOOK-ONLY: "${text.trim() || "(no caption)"}" (${label(what)}) may change data on the ${prod ? "production" : "deployed"} environment, and ${whoMayNot()}. Navigate with go() instead, or leave the step out.`);
    }
  }
  // type(), pick(), radio() (SPB-169): a widget whose name reads as a change is refused; what is typed or picked is
  // the viewer's choice, not a command. An on-change action that saves is stopped by the network guard.
  function lookOnlyName(t, what) {
    if (!lookOnlyNow() || typeof t !== "string" || !readsAsChange(nameWords(t))) return;
    throw new Error(`LOOK-ONLY: ${what} "${t}" may change data on the ${prod ? "production" : "deployed"} environment, and ${whoMayNot()}. Leave the step out.`);
  }

  /** Click a widget by its Mendix name (`mx-name-<name>`) or a locator, inside the top popup when inModal. Deployed: look only (see the top). */
  async function click(t, opts = {}) {
    const { pause = 900 } = opts;
    return act(t, opts, async () => {
      const el = resolve(t, opts);
      await el.waitFor({ state: "visible", timeout: opts.timeout ?? timeout });
      await lookOnly(el, t);
      await placeFor(el, opts.timeout ?? timeout);
      await el.scrollIntoViewIfNeeded().catch(() => {});
      await showPointer(el);
      guard();
      await el.click({ timeout: opts.timeout ?? timeout });
      await settle(pause);
    });
  }

  /** Move the pointer onto a widget without clicking (it shows in the video), and hold. */
  async function hover(t, opts = {}) {
    const { hold = 1200 } = opts;
    return act(t, opts, async () => {
      const el = resolve(t, opts);
      await placeFor(el, opts.timeout ?? timeout);
      await showPointer(el, false);
      await el.hover({ timeout: opts.timeout ?? timeout });
      await wait(hold);
    });
  }
  const point = hover;

  let hlLabel = "";
  /** Outline a widget (with a label, and { spot: true } to dim everything else) until highlight(false) or the next highlight. */
  async function highlight(t, text = "", opts = {}) {
    await flushCard();
    if (t === false || t === null) {
      await p.evaluate(() => window.__demo?.highlight(null)).catch(() => {});
      if (hlLabel) { hlLabel = ""; drainEvents(); logCaption(current); }
      return;
    }
    return act(t, opts, async () => {
      const el = resolve(t, opts);
      await el.waitFor({ state: "visible", timeout: opts.timeout ?? timeout });
      await el.scrollIntoViewIfNeeded().catch(() => {});
      await placeFor(el, opts.timeout ?? timeout);
      await el.evaluate((n, o) => window.__demo?.highlight(n, o), { text: plainText(text), spot: !!opts.spot });
      // the label is in the subtitle file as well as on screen (SPB-174)
      if (plainText(text) || hlLabel) {
        drainEvents();
        hlLabel = plainText(text);
        logCaption(hlLabel ? (current ? `${current} - ${hlLabel}` : hlLabel) : current);
      }
      if (opts.hold) await wait(opts.hold);
    });
  }

  /** Ease in on a widget, hold, ease back out. */
  async function zoom(t, factor = 1.6, opts = {}) {
    const { hold = 2500 } = opts;
    return act(t, opts, async () => {
      const el = resolve(t, opts);
      await el.waitFor({ state: "visible", timeout: opts.timeout ?? timeout });
      const zoomed = await el.evaluate((n, f) => window.__demo?.zoom(n, f), factor);
      if (!zoomed) { await wait(hold); return; } // already as big as the screen allows
      await wait(700 + hold);
      await p.evaluate(() => window.__demo?.zoom(null)).catch(() => {});
      await wait(800);
    });
  }

  /** Type into a text box or text area visibly, then Tab so Mendix takes the value ({ commit: false } stays in the box). */
  async function type(t, text, opts = {}) {
    const { commit = true } = opts;
    return act(t, opts, async () => { typing++; try {
      lookOnlyName(t, "typing into");
      const box = typeof t === "string" ? resolve(t, { ...opts, sub: ":is(input, textarea)" }) : t;
      await placeFor(box, opts.timeout ?? timeout);
      await showPointer(box);
      guard();
      await box.click({ timeout: opts.timeout ?? timeout });
      await box.fill("");
      await box.pressSequentially(String(text), { delay: 60 });
      guard();
      if (commit) await box.press("Tab");
      await settle(500);
    } finally { typing--; } });
  }

  // Close a Combo box menu: Escape, then (a multi-select stays open) the popup's header or a blur.
  async function closeMenu() {
    await p.keyboard.press("Escape");
    if (!(await p.locator(OPTION).count().catch(() => 0))) return;
    if (await p.locator(".modal-dialog").filter({ visible: true }).count()) await modal().locator(".modal-header").click({ timeout: 2000 }).catch(() => {});
    else await p.evaluate(() => document.activeElement?.blur()).catch(() => {});
  }

  /** Pick an option in a Combo box (single or multi). text: part of the option's text, a RegExp, or { exact: true } for the whole text; omitted = first. */
  async function pick(t, text, opts = {}) {
    const { inModal = true, exact = false } = opts;
    return act(t, { ...opts, inModal }, async () => {
      lookOnlyName(t, "picking in");
      const open = typeof t === "string" ? (inModal ? modal() : p).locator(selectors.comboOpen(t)).filter({ visible: true }).first() : t;
      await placeFor(open, opts.timeout ?? timeout);
      await showPointer(open);
      await open.click({ timeout: opts.timeout ?? timeout });
      await wait(700);
      const hasText = text === undefined ? undefined : exact || text instanceof RegExp ? exactText(text) : text;
      const option = (hasText ? p.locator(OPTION, { hasText }) : p.locator(OPTION)).first();
      try { await option.waitFor({ state: "visible", timeout: opts.timeout ?? timeout }); } catch (e) {
        if (e?.name !== "TimeoutError") throw e;
        // the box opened but the option isn't there: say so, with what is, rather than "no visible <box>"
        const seen = await p.locator(OPTION).allInnerTexts().catch(() => []);
        throw new Error(`NOT FOUND: no option ${quoted(String(text ?? "(any)"))} in ${quoted(label(t))}; it offers: ${seen.slice(0, 12).map((x) => x.trim()).join(", ") || "nothing"}`);
      }
      await option.scrollIntoViewIfNeeded().catch(() => {});
      await showPointer(option);
      guard();
      await option.click({ timeout: opts.timeout ?? timeout });
      await wait(600);
      await closeMenu();
      await settle(400);
    });
  }

  /** Pick the nth options (0-based) of a multi-select Combo box. */
  async function pickNth(t, indexes, opts = {}) {
    const { inModal = true } = opts;
    return act(t, { ...opts, inModal }, async () => {
      lookOnlyName(t, "picking in");
      const open = (inModal ? modal() : p).locator(selectors.comboOpen(t)).filter({ visible: true }).first();
      await placeFor(open, opts.timeout ?? timeout);
      await showPointer(open);
      await open.click();
      await wait(600);
      for (const i of [].concat(indexes)) { guard(); await p.locator(OPTION).nth(i).click(); await wait(400); }
      await closeMenu();
      await settle(400);
    });
  }

  /** Pick a Radio buttons option by its caption. */
  async function radio(t, text, opts = {}) {
    const { inModal = true } = opts;
    return act(t, { ...opts, inModal }, async () => {
      lookOnlyName(t, "choosing in");
      const el = (inModal ? modal() : p).locator(selectors.radioLabel(t), { hasText: text }).filter({ visible: true }).first();
      await placeFor(el, opts.timeout ?? timeout);
      await showPointer(el);
      guard();
      await el.click();
      await settle(600);
    });
  }

  /** Type into a Data grid 2 header filter by its widget name. */
  async function filter(t, text, opts = {}) {
    return act(t, opts, async () => {
      const box = p.locator(selectors.filterInput(t)).filter({ visible: true }).nth(opts.nth ?? 0);
      await placeFor(box, opts.timeout ?? timeout);
      await showPointer(box);
      await box.click();
      await box.fill("");
      await box.pressSequentially(String(text), { delay: 60 });
      await settle(900);
    });
  }

  /** Clear a header filter. */
  async function clearFilter(t, opts = {}) {
    return act(t, opts, async () => {
      await p.locator(selectors.filterInput(t)).filter({ visible: true }).nth(opts.nth ?? 0).fill("");
      await settle(900);
    });
  }

  /** Sort a Data grid 2 by a column header's caption, in the grid named `grid` (else the first match). */
  async function sortBy(header, { grid } = {}) {
    return act(header, {}, async () => {
      const h = p.locator(selectors.scope(grid)).locator(selectors.columnHeader(header)).filter({ visible: true }).first();
      await placeFor(h, timeout);
      await showPointer(h);
      await h.click();
      await settle(1200);
    });
  }

  /** Pick a value in a drop-down filter whose options are [role=option] (a status filter). */
  async function statusFilter(t, text) {
    return act(t, {}, async () => {
      await p.locator(selectors.widget(t)).filter({ visible: true }).first().click();
      await wait(600);
      await p.locator(selectors.listOption, { hasText: text }).first().click();
      await wait(1200);
      await p.keyboard.press("Escape");
      await settle(400);
    });
  }

  /** A Data grid 2 row by its text, in the grid named `grid`. */
  const row = (grid, text) => p.locator(`${selectors.widget(grid)} [role=row]`, { hasText: text }).filter({ visible: true }).first();

  /** Double-click a Data grid 2 row (a locator, or row(grid, text)): opens its popup. */
  async function dbl(r) {
    return act(r, {}, async () => {
      await placeFor(r, timeout);
      await showPointer(r);
      guard();
      await r.dblclick();
      await settle(1200);
    });
  }

  /** Scroll a wide grid (or any widget) sideways to its far right ("right") or back ("left"). */
  async function scrollSideways(t, to = "right") {
    return act(t, {}, async () => {
      await resolve(t).evaluate((g, to) => {
        for (const el of [g, ...g.querySelectorAll("*")]) if (el.scrollWidth > el.clientWidth + 20) el.scrollTo({ left: to === "right" ? el.scrollWidth : 0, behavior: "smooth" });
      }, to);
      await wait(900);
    });
  }

  /** Dismiss a message box by its OK button (or `text`), if one is open. Returns whether it clicked. */
  async function ok(text = "OK") {
    await flushCard();
    const box = p.locator(".modal-dialog").filter({ visible: true }).last();
    if (!(await box.count())) return false;
    const btn = box.locator("button").filter({ hasText: exactText(text) }).filter({ visible: true }).last();
    if (!(await btn.count())) return false;
    // Deployed, a box with more than one button is a question (a confirmation), not a message: look only.
    if (lookOnlyNow() && (await box.locator(".modal-footer button").count().catch(() => 0)) > 1) {
      throw new Error(`LOOK-ONLY: the open box asks a question on the ${prod ? "production" : "deployed"} environment; answering it may change data.`);
    }
    await showPointer(btn);
    guard();
    await btn.click();
    await settle(600);
    return true;
  }

  /** The widgets and text on the current screen, and a screenshot when `file` is given. For finding names and data. */
  async function probe(file) {
    await settle(300).catch(() => {});
    const r = await p.evaluate(() => {
      const vis = (n) => n.offsetParent !== null || n.getClientRects().length;
      const names = new Set();
      for (const el of document.querySelectorAll("[class*=mx-name-]")) {
        if (!vis(el)) continue;
        for (const c of el.classList) if (c.startsWith("mx-name-")) names.add(c.slice(8));
      }
      return { url: location.href, title: document.title, widgets: [...names], text: (window.__demo?.text() || document.body.innerText).slice(0, 4000) };
    });
    if (file) await p.screenshot({ path: file });
    return r;
  }

  /** Save a still: the page, one widget ({ target }), a region ({ region: { x, y, width, height } }) or the full page. */
  async function shot(file, { target: tgt, region, fullPage = false, inModal = false } = {}) {
    await flushCard();
    if (tgt) return act(tgt, { inModal }, () => resolve(tgt, { inModal }).screenshot({ path: file }));
    return p.screenshot({ path: file, ...(region ? { clip: region } : {}), fullPage });
  }

  let finishing = null;
  /**
   * Sign out, close the browser, save the video, cut it to the steps (from the first sign-in or mark(), to where the
   * steps ended), write the subtitle and chapter files and the step list, check it, and (demo, tutorial) make an MP4.
   * Returns the lines to report: the path first. Safe to call twice.
   */
  // an old copy of the library is named on the result's last line, after the video and the checks
  const oldLine = old ? `\nOLD LIBRARY: this script imports mendix-agentic ${old.mine}'s screen-demo; ${old.newest} is installed. Import from that one's folder.` : "";
  function finish() { return (finishing ||= doFinish().then((out) => out + oldLine)); }

  async function doFinish() {
    const lines = [];
    if (captureNote) lines.push(captureNote);
    let endAt = null, endUrl = "", frames = null;
    const video = record && !cast ? p.video() : null;
    try {
      if (record && !p.isClosed()) {
        if (story && end) {
          const e = typeof end === "string" ? { title: end } : end;
          await closeStep().catch(() => {});
          await card(e.title, e.subtitle || "", { seconds: e.seconds ?? 3, keep: true }).catch(() => {});
        } else await closeStep().catch(() => {});
        drainEvents();
        endAt = elapsed() + 0.3;
        endUrl = p.url();
        // the recorder drops its last moments when the browser closes: keep the end inside what it wrote (cut off,
        // so the video is no longer)
        if (!cast) {
          await sleep(700).catch(() => {});
          // when the end card was drawn, read after endAt so the cut is unchanged (SPB-240)
          if (story && end) {
            // at most 2 s: a hung page must not hold up the close
            const at = await Promise.race([p.evaluate(() => window.__demo?.endDrawn ?? null).catch(() => null), sleep(2000).then(() => null, () => null)]);
            if (typeof at === "number" && at > t0) endCardAt = (at - t0) / 1000;
          }
        }
      }
      if (cast) frames = await cast.stop().catch(() => null);
      await signOut().catch(() => {});
      await ctx.close().catch(() => {});
    } finally {
      await browser.close().catch(() => {});
    }
    if (signOutProblem) lines.push(signOutProblem);
    if (badHides.size) lines.push(hideLine());
    if (!record) {
      if (pageErrors.length) lines.push(`PAGE ERRORS: ${pageErrors.join(" / ")}`);
      return ["LOOKED: no video kept", ...lines].join("\n");
    }
    const stem = `${outDir}${name}`;
    const uncut = `${stem}.uncut.webm`;
    let dest = `${stem}.webm`, keepRaw = false;
    try {
      // a WebM open in a player can't be replaced: save beside it and say so, rather than lose the recording
      try { rmSync(dest, { force: true }); } catch (e) {
        const alt = `${stem}.${Date.now()}.webm`;
        lines.push(`NOT REPLACED: ${dest} could not be replaced (${e.code || String(e.message).split("\n")[0]}; open in a player?); this recording is ${alt}`);
        dest = alt;
      }
      const head = [dest];
      // the steps' clock: where the video starts (the first sign-in, or mark(); else the first page) and ends
      let fromClock = startAt > 0.5 ? startAt : (firstPageAt ?? 0);
      let cut = true, startNotCut = "", cutFrom = fromClock, cutTo = endAt, mp4Source = dest;
      if (cast) {
        // the screencast's frames are on the steps' clock: the cut video is encoded once, exactly from..to
        const fs = frames || cast.frames;
        const to = endAt ?? ((fs.at(-1)?.at ?? fromClock) + 0.3);
        try {
          const ff = ensureFullFfmpeg(process.env, { log: (m) => process.stderr.write(m + "\n") });
          if (!framesBetween(fs, fromClock, to).length) return [`NO VIDEO: nothing was drawn on screen to record`, ...lines].join("\n");
        encodeFrames(ff, fs, dest, { from: fromClock, to, width: frame.video.width, height: frame.video.height });
        } catch (e) {
          keepRaw = true;   // the frames are the recording: keep them
          throw new Error(`NO VIDEO: the screencast's frames could not be encoded (${String(e.message || e).split("\n")[0]}); they are kept in ${raw}frames. startDemo({ capture: "playwright" }) records with Playwright's recorder.`);
        }
        cutTo = to;
      } else {
        renameSync(await video.path(), dest);
        // the recorder runs behind the steps' clock: move the cut by what it lagged (SPB-172)
        // measured where the cut starts when a title card opens it (SPB-211): the recorder's lag drifts on a busy
        // machine, so the flash before the sign-in is used only when there is no card, or it isn't found
        const ffl = findFullFfmpeg();
        const flash = flashLag(ffl, dest, markerAt);
        const atCard = cardAt !== null && fromClock === cardStart ? cardLag(ffl, dest, cardAt, { fadeAt }) : null;
        // the card's lag, else the flash's (or, with no flash found, the RECORDER_LAG guess: measured false)
        const start = startLagOf(atCard, flash);
        const lag = start.lag;
        testHooks.lastLag = lag;
        testHooks.lastLagAt = start.at;
        testHooks.lastCardAt = cardAt; testHooks.lastFlashLag = flash.lag;
        cutFrom = Math.max(0, fromClock - lag);
        // the lag is timed at the fade's middle (or at the settled card); a recorder that stretched the fade, or a lag
        // overstated by a late fade end, could put the start before the card has settled: start at the settled card
        // instead, and the steps' clock with it (the video is shorter, never longer)
        if (atCard && atCard.cardFrom > cutFrom) { fromClock += atCard.cardFrom - cutFrom; cutFrom = atCard.cardFrom; }
        cutTo = endAt !== null ? endAt - lag : null;
        // the recorder's lag at the end card (SPB-240): on a busy machine it drifts later through the recording, and
        // the subtitles, lined up at the start, run ahead of the video by the end. Said, not corrected: the video is
        // unchanged. The window reaches 2 s after the card (0.9 s of drift was seen) and 1 s before it (the flash's lag
        // range), and only it is
        // decoded. Only against a start lag that was measured: the RECORDER_LAG guess against a measurement isn't drift.
        const atEnd = endCardAt !== null ? cardLag(ffl, dest, endCardAt, { before: 1.0, after: 2.0, seek: true }) : null;
        testHooks.lastEndLag = atEnd?.lag ?? null;
        const drift = recorderDrift(start.measured ? lag : null, atEnd?.lag ?? null, { from: captureFrom });
        if (drift) lines.push(drift);
        if (mp4 ?? story) { copyFileSync(dest, uncut); mp4Source = uncut; }
        try {
          // an end a little past the last frame the recorder wrote is clamped by the cut; past that, cut the start alone
          try { testHooks.cutRange(dest, cutFrom, cutTo); } catch (e) {
            if (!(cutFrom > 0 && cutTo !== null && /^PAST-THE-END: the end\b/.test(String(e.message)))) throw e;
            testHooks.cutRange(dest, cutFrom, null);
            cutTo = null;
          }
        } catch (e) {
          cut = fromClock === 0;
          mp4Source = dest;
          const why = String(e.stderr || "").trim().split("\n").pop() || String(e.message || e).split("\n")[0];
          if (fromClock > 0) startNotCut = why;
          lines.push(`NOT CUT (${fromClock > 0 ? "the video still opens on the sign-in" : "the end was not trimmed"}): ${why}`);
        }
      }
      const offset = cut ? fromClock : 0;
      const length = endAt !== null ? (cut ? endAt - fromClock : endAt) : Infinity;
      // subtitles (escaped), chapters
      const cues = cuesFrom(log, offset, offset + length);
      if (cues.length) { writeFileSync(`${stem}.vtt`, cuesToVtt(cues)); head.push(`${stem}.vtt`); }
      const shifted = marks.filter((m) => m.at >= offset - 0.5).map((m) => ({ ...m, at: Math.max(0, m.at - offset) }));
      if (shifted.length) { writeFileSync(`${stem}.chapters.vtt`, chaptersVtt(shifted, length === Infinity ? shifted.at(-1).at + 5 : length)); head.push(`${stem}.chapters.vtt`); }
      // the checks and the contact sheet
      try {
        const b = await loadChromium(root).launch(INSPECT_LAUNCH);
        try {
          const opened = await openVideo(b, dest);
          const grey = await greyFrames(opened, { fps: 2, w: 160, h: 90 });
          await opened.page.close();
          const analysis = analyseFrames(grey, { fps: 2, stillSeconds: 8 });
          const checkDir = `${outDir}.checks\\`;
          mkdirSync(checkDir, { recursive: true });
          const sheet = `${checkDir}${name}.png`;
          const pick = cues.length >= 4 ? cues.slice(0, 12) : [];
          await contactSheet(b, dest, sheet, pick.length ? { times: pick.map((c) => (c.start + c.end) / 2), labels: pick.map((c) => c.text) } : { count: 9 });
          lines.push(`CONTACT ${sheet}`);
          const verdict = [
            ...checkLines({ analysis, kind, startUrl: cut ? startUrl : "", endUrl, cut, signInCut: cutSignIn && fromClock > 0, title: story ? title : "x" }),
            ...teachingLines({ cues, actions: actions.filter((a) => a >= offset && a <= offset + length).map((a) => a - offset), length: Math.min(length, analysis.duration), texts: heldTexts }),
          ];
          lines.push(...(verdict.length ? verdict : ["CHECKS OK"]));
        } finally { await b.close().catch(() => {}); }
      } catch (e) {
        lines.push(`CHECKS NOT RUN: ${String(e.message || e).split("\n")[0]}`);
      }
      // production only (seen is filled there and nowhere else)
      if (prod && story && seen.size) lines.push(`ON SCREEN (test data or addresses; mask or hide them): ${[...seen.keys()].join(" | ")}`);
      if (pageErrors.length) lines.push(`PAGE ERRORS: ${pageErrors.join(" / ")}`);
      // a copy that plays in PowerPoint and Teams, with its subtitles, chapters and a poster, still stretches sped up;
      // never one that still opens on the sign-in, or shows a name that must not appear (SPB-171)
      const held = [
        startNotCut && `the sign-in could not be cut out (${startNotCut}), so the video still opens on it`,
        nameHits.length && `${nameHits.map(quoted).join(", ")} appeared on screen on production (screenDemo.mustNotAppear)`,
      ].filter(Boolean).join(", and ");
      let mp4Made = false;
      if ((mp4 ?? story) && held) lines.push(`NO MP4: ${held}; no copy to share was made. Fix that and record it again.`);
      else if (mp4 ?? story) {
        try {
          const ff = ensureFullFfmpeg(process.env, { log: (m) => process.stderr.write(m + "\n") });
          const fromUncut = mp4Source === uncut;
          const r = finishMp4({
            ffmpeg: ff, source: mp4Source, out: `${stem}.mp4`, start: fromUncut ? cutFrom : 0, end: fromUncut ? cutTo : null,
            vtt: cues.length ? `${stem}.vtt` : null, chapters: shifted.length ? `${stem}.chapters.vtt` : null,
            title: story ? title || "" : "", speedUp,
          });
          head.push(r.out);
          if (r.poster) head.push(r.poster);
          mp4Made = true;
          if (r.saved >= 0.5) lines.push(`SPED UP: ${r.saved.toFixed(1)} s of still screen taken out of the MP4 (startDemo({ speedUp: false }) keeps it)`);
        } catch (e) { lines.push(`NO MP4: ${String(e.message || e).split("\n")[0]}`); }
      }
      // the step list names the copy that is shared: the MP4 when there is one
      if (steps.length) { writeFileSync(`${stem}.md`, stepsMarkdown({ title: title || name, steps, video: `${basename(mp4Made ? `${stem}.mp4` : dest)}` })); head.push(`${stem}.md`); }
      return [...head, ...lines].join("\n");
    } finally {
      // nothing a failed or stopped run leaves behind
      rmSync(uncut, { force: true });
      if (!keepRaw) rmSync(raw, { recursive: true, force: true });
      let saved = false;
      try { saved = statSync(dest).size > 0; } catch {}
      settlePrevious(saved);
    }
  }

  /**
   * Run the demo body (after setup, off camera); always signs out and saves, even when a step throws, the run takes too
   * long, or on Ctrl-C. Then teardown, off camera (on Ctrl-C too). A stopped run stops: the body's next step throws.
   */
  async function run(body) {
    let failed = null, signalled = null;
    let tornDown = null;
    const tearDown = () => (tornDown ||= (async () => {
      if (!teardown) return "";
      try { await offCamera(teardown, "teardown"); return ""; } catch (e) { return `\nTEARDOWN FAILED: ${String(e.message || e).split("\n")[0]}`; }
    })());
    const saved = () => finish().catch((e) => `SAVE FAILED: ${String(e.message || e).split("\n")[0]}`);
    // Ctrl-C (SPB-168): stop the body, sign out and save, run the teardown, then exit
    const onSignal = (sig) => (signalled ||= (async () => {
      stop(sig === "SIGTERM" || sig === "SIGBREAK" ? sig : "Ctrl-C");
      let out = await saved();
      out += await tearDown();
      console.log(out);
      process.exit(130);
    })());
    const signals = ["SIGINT", "SIGTERM", "SIGBREAK"].filter((s) => process.platform === "win32" || s !== "SIGBREAK");
    const handlers = signals.map((s) => [s, () => onSignal(s)]);
    for (const [s, h] of handlers) process.once(s, h);
    let timer;
    try {
      if (setup) await offCamera(setup, "setup");
      // a body stopped by the time limit throws at its next step; that failure is expected, not a crash
      const work = Promise.resolve().then(body);
      work.catch(() => {});
      await Promise.race([
        work,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const why = `TOO LONG: the steps ran past ${maxSeconds} s (startDemo({ maxSeconds }))`;
            stop(why);
            reject(new Error(why));
          }, maxSeconds * 1000);
        }),
      ]);
    } catch (e) { failed = String(e.message || e).split("\n")[0]; }
    clearTimeout(timer);
    // a refused save or a name seen after the last step's checks still fails the run
    if (!failed && refused.length) failed = lookOnlyError().message;
    if (!failed && nameHits.length) failed = mustNotError().message;
    // after Ctrl-C the signal handler finishes, tears down and exits; nothing here may end the process first
    if (signalled) await new Promise(() => {});
    let out;
    try { out = await saved(); } finally {
      for (const [s, h] of handlers) process.removeListener(s, h);
    }
    out += await tearDown();
    if (failed) throw new Error(`STEP FAILED: ${failed}\nPartial video: ${out}`);
    return out;
  }

  // setup and teardown run in their own browser with no video, so nothing they do is seen.
  async function offCamera(fn, what) {
    const s = await startDemo({ ...options, name: `${name}-${what}`, record: false, setup: undefined, teardown: undefined });
    await s.run(() => fn(s));
  }

  // what the body calls: each refuses to act once the run is stopped (SPB-168); finish() and run() are not stopped
  const stoppable = { wait, settle, caption, say, step, chapter, card, tab, go, signIn, click, hover, point, highlight, zoom, type, pick, pickNth, radio, filter, clearFilter, sortBy, statusFilter, dbl, scrollSideways, ok, probe, shot };
  // what each action is called in an error, with its widget (SPB-172)
  const VERBS = {
    click: "click", hover: "point at", point: "point at", highlight: "highlight", zoom: "zoom in on", type: "type into",
    pick: "pick in", pickNth: "pick in", radio: "choose in", filter: "filter", clearFilter: "clear the filter", sortBy: "sort by",
    statusFilter: "filter", dbl: "double-click", scrollSideways: "scroll", ok: "answer the box", go: "go to", signIn: "sign in as",
  };
  const named = (x) => (typeof x === "string" ? ` ${quoted(x)}` : x && typeof x === "object" ? " an element" : "");
  for (const [k, fn] of Object.entries(stoppable)) {
    stoppable[k] = async (...a) => {
      guard();
      if (!VERBS[k] || (k === "highlight" && (a[0] === false || a[0] === null))) return fn(...a);
      begin(`${VERBS[k]}${named(a[0])}`);
      const mine = doing;
      try { return await fn(...a); } finally { mine.done = true; }
    };
  }
  return {
    page: p, base, target, kind, outDir, frame, modal, row, mark, signOut, finish, run, production: prod, clock: elapsed, ...stoppable,
  };
}
