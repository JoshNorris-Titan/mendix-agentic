// The design page's own look and scripts, used by build-page.mjs.
//   PAGE_CSS      the page chrome (never reaches a design: each design is its own frame document)
//   PAGE_SCRIPT   builds the design frames, hands them the theme, sizes them, copies the answers
//   FRAME_HELPER  runs inside each design frame: takes the theme, reports its height, and makes the
//                 common Mendix clicks work (tabs, group boxes, combo boxes, popups, data-ux-* helpers)

export const PAGE_CSS = String.raw`
:root {
  --bg: #f4f6f7; --surface: #ffffff; --ink: #17212a; --muted: #586472; --line: #d6dde3;
  --accent: #1f6f78; --accent-soft: #dcefef; --human: #6a4fa3;
  --bug: #a4372b;
  --display: "IBM Plex Sans Condensed", "Arial Narrow", system-ui, sans-serif;
  --body: "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  --mono: "IBM Plex Mono", ui-monospace, Consolas, monospace;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #11171c; --surface: #19212a; --ink: #e4e9ee; --muted: #98a4b1; --line: #2a3541;
    --accent: #5fbcc5; --accent-soft: #173336; --human: #b19be0;
    --bug: #f0a196;
    color-scheme: dark;
  }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.6 var(--body);
  padding-left: max(16px, env(safe-area-inset-left, 0px));
  padding-right: max(16px, env(safe-area-inset-right, 0px));
  overflow-x: hidden;
}
main { max-width: 1100px; margin: 0 auto; padding-block: 32px 72px; display: grid; gap: 36px; min-width: 0; }
main > * { min-width: 0; }
h1, h2, h3 { font-family: var(--display); line-height: 1.15; text-wrap: balance; margin: 0; }
h1 { font-size: clamp(1.8rem, 4vw, 2.4rem); max-width: 30ch; }
h2 { font-size: 1.35rem; }
h3 { font-size: 1.15rem; }
h4 { margin: 0 0 4px; font: 600 13px/1.4 var(--body); color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
p { margin: 0; max-width: 72ch; }
.muted { color: var(--muted); }
.eyebrow { font: 500 12px/1.4 var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--accent); }
header.top { display: grid; gap: 10px; }
section { display: grid; gap: 14px; }
.summary { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 22px; gap: 14px; }
ul.plain { margin: 0; padding-left: 20px; display: grid; gap: 6px; max-width: 72ch; }
.settled { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.settled li { display: grid; grid-template-columns: 9rem 1fr; gap: 12px; align-items: baseline; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
.settled li b { font: 500 12px/1.4 var(--mono); letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.sect-head { display: flex; flex-wrap: wrap; gap: 8px 20px; align-items: baseline; justify-content: space-between; }
.tabs-head { display: flex; flex-wrap: wrap; gap: 8px 20px; align-items: end; justify-content: space-between; border-bottom: 1px solid var(--line); }
.tabs { display: flex; flex-wrap: wrap; gap: 4px; }
.tabs button { font: 600 15px/1.3 var(--body); color: var(--muted); background: none; border: 0; border-bottom: 3px solid transparent; padding: 10px 14px; min-height: 44px; cursor: pointer; text-align: left; }
.tabs button small { display: block; font-weight: 400; font-size: 13px; }
.tabs button[aria-selected="true"] { color: var(--ink); border-bottom-color: var(--accent); }
.panel { display: grid; gap: 36px; min-width: 0; }
.panel[hidden] { display: none; }
.panel > * { min-width: 0; }
.mark { font-size: 14px; color: var(--muted); display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
.design { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 18px; display: grid; gap: 14px; min-width: 0; }
.design.today { border-style: dashed; }
.design[hidden] { display: none; }
.views { display: flex; flex-wrap: wrap; gap: 6px; position: sticky; top: 0; z-index: 5; background: var(--bg); padding: 8px 0; }
.views button { font: 600 15px/1.2 var(--body); color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 6px; padding: 8px 14px; min-width: 48px; max-width: 15rem; min-height: 44px; text-align: left; cursor: pointer; }
.views button b { font-weight: 600; }
.views button small { display: block; font-weight: 400; font-size: 12px; color: var(--muted); }
.views button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--surface); }
.views button[aria-pressed="true"] small { color: inherit; }
.fit { display: grid; gap: 8px; min-width: 0; }
.fit > * { min-width: 0; }
.scaled { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; font-size: 14px; color: var(--muted); }
.scaled[hidden] { display: none; }
.scaled button { font: 600 14px/1.2 var(--body); color: var(--accent); background: none; border: 1px solid var(--line); border-radius: 6px; padding: 8px 12px; min-height: 40px; cursor: pointer; }
.fit.big { display: block; position: fixed; inset: 0; z-index: 20; background: var(--bg); overflow: auto; padding: 0 12px 12px; }
.big .scaled { position: sticky; top: 0; left: 0; background: var(--bg); padding: 10px 0; z-index: 1; }
.big .frame-wrap { overflow: visible; width: max-content; margin: 0 auto; }
body.has-big { overflow: hidden; }
.design-head { display: grid; gap: 6px; }
.letter { display: inline-grid; place-items: center; width: 1.7em; height: 1.7em; border-radius: 6px; background: var(--accent); color: var(--surface); font-size: .9em; margin-right: 4px; }
.frame-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 6px; background: #ffffff; -webkit-overflow-scrolling: touch; }
.frame-wrap iframe { display: block; margin: 0 auto; border: 0; max-width: none; background: #ffffff; transform-origin: 0 0; }
.frame-error { color: var(--bug); font-size: 14px; }
.pros { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px 24px; font-size: 14px; }
.pick { display: grid; gap: 8px; }
fieldset { border: 1px solid var(--line); border-radius: 8px; background: var(--surface); padding: 16px 18px; margin: 0; display: grid; gap: 8px; min-width: 0; }
legend { font-weight: 600; padding: 0 6px; max-width: 100%; }
p.why { color: var(--muted); font-size: 14px; margin-bottom: 4px; }
label.opt { display: grid; grid-template-columns: 20px 1fr; gap: 8px; align-items: start; cursor: pointer; padding: 4px 0; }
label.opt input { margin-top: 5px; accent-color: var(--accent); }
label.opt small { display: block; color: var(--muted); font-size: 13px; }
.rec { color: var(--accent); font: 600 12px/1 var(--body); letter-spacing: .02em; margin-left: 6px; white-space: nowrap; }
textarea { width: 100%; font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 6px; padding: 10px; }
textarea.note { min-height: 64px; }
.actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
button#copy { font: 600 15px/1 var(--body); background: var(--accent); color: var(--bg); border: 0; border-radius: 6px; padding: 12px 18px; cursor: pointer; min-height: 44px; }
button:focus-visible, textarea:focus-visible, input:focus-visible { outline: 2px solid var(--human); outline-offset: 2px; }
#status { color: var(--muted); font-size: 14px; }
.approved { border-left: 3px solid var(--accent); padding-left: 14px; }
#out { font: 13px/1.5 var(--mono); min-height: 160px; }
@media (max-width: 560px) {
  .settled li { grid-template-columns: 1fr; gap: 2px; }
  .design { padding: 12px; }
  .views { flex-wrap: nowrap; overflow-x: auto; }
  .views button { flex: none; }
  .summary { padding: 16px; }
}
`;

export const PAGE_SCRIPT = String.raw`
(function () {
  var data = JSON.parse(document.getElementById("ux-data").textContent);
  var theme = document.getElementById("ux-theme").textContent;
  var fonts = JSON.parse(document.getElementById("ux-fonts").textContent);
  var mark = document.getElementById("mark");
  var frames = {};
  function tell(w, m) { w.postMessage.call(w, m, "*"); }

  window.addEventListener("message", function (e) {
    var m = e.data || {};
    if (!m.ux) return;
    var fr = frames[m.id];
    if (!fr || e.source !== fr.el.contentWindow) return;
    if (m.type === "ready") {
      tell(e.source, { ux: 1, type: "theme", css: theme, fonts: fonts });
      tell(e.source, { ux: 1, type: "mark", on: !mark || mark.checked });
    } else if (m.type === "themed") {
      fr.el.setAttribute("data-themed", "1");
    } else if (m.type === "size") {
      fr.h = Math.max(fr.min, Number(m.h) || 0);
      fit(fr);
    } else if (m.type === "error") {
      var p = document.querySelector('[data-error-for="' + CSS.escape(m.id) + '"]');
      if (p) { p.hidden = false; p.textContent = "Some of this design's clicks don't work: " + m.msg; }
    }
  });

  data.components.forEach(function (c) { (c.today ? [c.today] : []).concat(c.designs).forEach(function (d) {
    var slot = document.querySelector('.frame-slot[data-design="' + CSS.escape(d.key) + '"]');
    if (!slot) return;
    var f = document.createElement("iframe");
    f.title = d === c.today ? (c.name ? c.name + ", " : "") + d.title : (c.name ? c.name + ", design " : "Design ") + d.id + ": " + d.title;
    f.style.width = d.width === "auto" ? "100%" : d.width + "px";
    f.style.height = d.minHeight + "px";
    f.setAttribute("loading", "eager");
    // scripts run, but in an origin of their own: a design can't reach this page (no allow-same-origin)
    f.setAttribute("sandbox", "allow-scripts");
    // a design wider than the page is shrunk to fit; the button shows it full size without reloading it
    var wrap = slot.parentElement, box = document.createElement("div"), bar = document.createElement("div"), said = document.createElement("span"), big = document.createElement("button");
    wrap.parentElement.insertBefore(box, wrap);
    box.className = "fit"; bar.className = "scaled"; bar.hidden = true;
    big.type = "button";
    bar.appendChild(said); bar.appendChild(big);
    box.appendChild(bar); box.appendChild(wrap);
    var fr = frames[d.key] = { el: f, min: d.minHeight, h: d.minHeight, w: d.width, slot: slot, wrap: wrap, box: box, bar: bar, said: said, big: big };
    big.addEventListener("click", function () { full(fr, !box.classList.contains("big")); });
    if (window.ResizeObserver) new ResizeObserver(function () {
      // a screen that was hidden measured itself as nothing, so it measures again when it's first seen
      var seenNow = box.clientWidth > 0;
      if (seenNow && !fr.seen && f.contentWindow) tell(f.contentWindow, { ux: 1, type: "shown" });
      fr.seen = seenNow;
      fit(fr);
    }).observe(box);
    f.srcdoc = d.html;
    slot.appendChild(f);
  }); });
  function full(fr, on) {
    fr.box.classList.toggle("big", on);
    document.body.classList.toggle("has-big", on);
    fit(fr);
    fr.big.focus();
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") Object.keys(frames).forEach(function (k) { if (frames[k].box.classList.contains("big")) full(frames[k], false); });
  });
  function fit(fr) {
    fr.el.style.height = fr.h + "px";
    var isBig = fr.box.classList.contains("big"), room = fr.wrap.clientWidth;
    if (fr.w === "auto" || (!room && !isBig)) return;
    var by = isBig ? 1 : Math.min(1, room / fr.w);
    fr.el.style.transform = by < 1 ? "scale(" + by + ")" : "";
    fr.el.style.margin = by < 1 ? "0" : "";
    fr.slot.style.height = by < 1 ? Math.ceil(fr.h * by) + "px" : "";
    fr.slot.style.overflow = by < 1 ? "hidden" : "";
    fr.bar.hidden = !isBig && by === 1;
    fr.said.textContent = isBig ? "Full size" : "Shrunk to " + Math.round(by * 100) + "% to fit";
    fr.big.textContent = isBig ? "Back to the page" : "See it full size";
  }

  // The row of buttons shows one screen at a time.
  Array.prototype.forEach.call(document.querySelectorAll("[data-show]"), function (b) {
    b.addEventListener("click", function () {
      Array.prototype.forEach.call(document.querySelectorAll('[data-in="' + b.getAttribute("data-in") + '"]'), function (o) {
        o.setAttribute("aria-pressed", o === b ? "true" : "false");
        document.getElementById("design-" + o.getAttribute("data-show")).hidden = o !== b;
      });
    });
  });

  // One tab per component. A tab counts as looked at once it has been shown.
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tabs [role="tab"]')), seen = {};
  function showTab(i, focus) {
    tabs.forEach(function (t, j) {
      var on = i === j;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    seen[data.components[i].key] = true;
    if (focus) tabs[i].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { showTab(i); });
    t.addEventListener("keydown", function (e) {
      var n = tabs.length, to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); showTab(to, true); }
    });
  });
  if (tabs.length) showTab(0);
  function unseen(c) { return tabs.length > 0 && !c.approved && !seen[c.key]; }

  if (mark) mark.addEventListener("change", function () {
    Object.keys(frames).forEach(function (id) {
      var w = frames[id].el.contentWindow;
      if (w) tell(w, { ux: 1, type: "mark", on: mark.checked });
    });
  });

  function val(sel) { var el = document.querySelector(sel); return el ? el.value.trim() : ""; }
  function answers() {
    var lines = ["Answers on the design: " + data.title];
    data.components.forEach(function (c) {
      if (c.name) lines.push("", "== " + c.name + (c.approved ? " (already approved)" : ""));
      // what's picked in a tab nobody opened is only what the page picked, so it isn't passed on
      if (unseen(c)) { lines.push("This tab wasn't opened. Not approved."); return; }
      var picked = null;
      if (c.designs.length > 1) {
        picked = document.querySelector('input[name="design-' + c.key + '"]:checked');
        var title = "";
        c.designs.forEach(function (d) { if (picked && d.id === picked.value) title = d.title; });
        lines.push("Design: " + (!picked ? "(none picked)" : picked.value === "none" ? "None of these" : picked.value + ". " + title));
      }
      var now = c.today ? val('[data-design-note="' + CSS.escape(c.today.key) + '"]') : "";
      if (now) lines.push("Today's screen doesn't match the app: " + now);
      c.designs.forEach(function (d) {
        var n = val('[data-design-note="' + CSS.escape(d.key) + '"]');
        if (n) lines.push("Notes on design " + d.id + " (" + d.title + "): " + n);
      });
      c.questions.forEach(function (q, i) {
        var a = document.querySelector('input[name="q-' + c.key + '-' + i + '"]:checked');
        lines.push(q.id + ". " + q.text);
        lines.push("  Answer: " + (a ? a.value : "(none)"));
        var n = val('[data-qi="' + c.key + '-' + i + '"]');
        if (n) lines.push("  Comment: " + n);
      });
      if (!c.approved) {
        var ap = document.querySelector('input[name="approval-' + c.key + '"]:checked'), said = ap ? ap.value : "(none)";
        // an approval with no design behind it approves nothing
        if (c.designs.length > 1 && (!picked || picked.value === "none") && /^Approved/.test(said)) said = "Not yet (no design picked)";
        lines.push("Approval: " + said);
      }
    });
    var notes = val("#notes");
    if (notes) lines.push(tabs.length ? "\nNotes: " + notes : "Notes: " + notes);
    return lines.join("\n");
  }

  if (document.getElementById("copy")) document.getElementById("copy").addEventListener("click", function () {
    var text = answers();
    var skipped = data.components.filter(unseen).map(function (c) { return c.name; });
    var missed = skipped.length ? " Not approved, because you haven't opened it: " + skipped.join(", ") + "." : "";
    var status = document.getElementById("status"), out = document.getElementById("out");
    function fallback() {
      out.value = text; out.hidden = false; out.rows = Math.min(24, text.split("\n").length + 1);
      out.focus(); out.select();
      status.textContent = "Copy was blocked. The text is selected below: press Ctrl+C." + missed;
    }
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
      navigator.clipboard.writeText(text).then(function () {
        out.hidden = true; status.textContent = "Copied. Paste it into the chat." + missed;
      }, fallback);
    } catch (err) { fallback(); }
  });
})();
`;

export const FRAME_HELPER = String.raw`
(function () {
  var ID = __ID__, ICONS = __ICONS__;
  window.uxIcon = function (name) { if (!ICONS[name]) throw new Error("no icon called " + name); return ICONS[name]; };
  var root = document.getElementById("ux-root");
  var extra = 0;
  function send(m) { m.ux = 1; m.id = ID; try { parent.postMessage.call(parent, m, "*"); } catch (e) {} }
  // an open combo box's menu floats, so it's counted too
  function size() {
    var menus = qsa(".widget-combobox-menu,.widget-dropdown-filter-popover").map(function (m) { return m.offsetHeight ? Math.ceil(m.getBoundingClientRect().bottom + window.scrollY + 16) : 0; });
    send({ type: "size", h: Math.max.apply(null, [Math.ceil(root.getBoundingClientRect().height), extra].concat(menus)) });
  }
  window.addEventListener("error", function (e) {
    if (/ResizeObserver/.test(e.message)) return;
    window.__uxerr = e.message;
    send({ type: "error", msg: e.message });
  });
  window.addEventListener("message", function (e) {
    var d = e.data || {};
    if (!d.ux || e.source !== parent) return;
    if (d.type === "theme" && !document.getElementById("ux-theme")) {
      var s = document.createElement("style");
      s.id = "ux-theme";
      s.textContent = d.css;
      document.head.insertBefore(s, document.head.firstChild);
      (d.fonts || []).forEach(function (href) {
        var l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.insertBefore(l, s);
      });
      send({ type: "themed" });
      setTimeout(size, 30);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(size);
      extra = 0; // measured before the theme arrived
      openPopups().forEach(place);
    } else if (d.type === "shown") {
      openPopups().forEach(place);
      size();
    } else if (d.type === "mark") {
      document.documentElement.classList.toggle("ux-nomark", !d.on);
    }
  });
  if (window.ResizeObserver) new ResizeObserver(size).observe(root);
  window.addEventListener("load", size);

  function qsa(sel, from) { try { return Array.prototype.slice.call((from || document).querySelectorAll(sel)); } catch (e) { return []; } }
  function openPopups() { return qsa("[data-ux-popup]").filter(function (p) { return !p.hidden; }); }
  // A popup sits where the Mendix client puts it, and the frame grows to fit it.
  function place(p) {
    var w = p.querySelector(".mx-window, .modal-dialog");
    if (!w) return;
    var r = w.getBoundingClientRect();
    extra = Math.max(extra, Math.ceil(r.height + 48));
    size();
    var H = window.innerHeight, W = window.innerWidth;
    w.style.top = Math.max(20, 0.7 * (H / 2 - r.height / 2)) + "px";
    w.style.left = Math.max(20, W / 2 - r.width / 2) + "px";
  }
  window.addEventListener("resize", function () { openPopups().forEach(place); });
  // a pop-up that grows after a click still fits, with its buttons in view
  if (window.ResizeObserver) {
    var grown = new ResizeObserver(function () { openPopups().forEach(place); });
    qsa("[data-ux-popup]").forEach(function (p) { var w = p.querySelector(".mx-window, .modal-dialog"); if (w) grown.observe(w); });
  }
  function show(el) {
    el.hidden = false;
    if (el.style.display === "none") el.style.display = "";
    if (el.hasAttribute("data-ux-popup")) place(el);
    size();
  }
  function hide(el) {
    if (!el) return;
    el.hidden = true;
    if (el.hasAttribute("data-ux-popup") && !openPopups().length) extra = 0;
    size();
  }
  function toggle(el) { if (el.hidden || el.style.display === "none") show(el); else hide(el); }
  qsa("[data-ux-popup]:not([hidden])").forEach(function (p) { setTimeout(function () { place(p); }, 0); });

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('a[href="#"]')) e.preventDefault();

    var op = t.closest("[data-ux-open]");
    if (op) qsa(op.getAttribute("data-ux-open")).forEach(show);
    var tg = t.closest("[data-ux-toggle]");
    if (tg) qsa(tg.getAttribute("data-ux-toggle")).forEach(toggle);
    var cl = t.closest("[data-ux-close]");
    if (cl) { var sel = cl.getAttribute("data-ux-close"); (sel ? qsa(sel) : [cl.closest("[data-ux-popup]")]).forEach(hide); }
    var x = t.closest("[data-ux-popup] .mx-window-header .close");
    if (x) hide(x.closest("[data-ux-popup]"));

    // Tab container: the clicked tab and its pane become active.
    var tab = t.closest('.mx-tabcontainer-tabs [role="tab"]');
    if (tab) {
      var tc = tab.closest(".mx-tabcontainer");
      var tabs = qsa(":scope > .mx-tabcontainer-tabs > li > [role=tab]", tc);
      var panes = qsa(":scope > .mx-tabcontainer-content > .mx-tabcontainer-pane", tc);
      var at = tabs.indexOf(tab);
      tabs.forEach(function (a, i) {
        var on = i === at;
        a.parentElement.className = on ? "active" : "";
        a.setAttribute("aria-selected", on ? "true" : "false");
        a.tabIndex = on ? 0 : -1;
      });
      var target = tab.getAttribute("aria-controls");
      panes.forEach(function (p, i) { p.classList.toggle("active", target ? p.id === target : i === at); });
      size();
    }

    // Collapsible group box.
    var gh = t.closest(".mx-groupbox-collapsible > .mx-groupbox-header");
    if (gh) {
      var gb = gh.parentElement, collapsed = !gb.classList.contains("collapsed");
      gb.classList.toggle("collapsed", collapsed);
      gh.setAttribute("aria-expanded", collapsed ? "false" : "true");
      var icon = gh.querySelector(".mx-groupbox-collapse-icon");
      if (icon) { icon.classList.toggle("mx-icon-add", collapsed); icon.classList.toggle("mx-icon-substract", !collapsed); }
      var body = gb.querySelector(":scope > .mx-groupbox-body");
      if (body) body.style.display = collapsed ? "none" : "";
      size();
    }

    // The menu button in the top bar opens and closes the app's menu.
    var tb = t.closest(".toggle-btn, .toggle-btn-sidebar");
    if (tb) {
      var side = qsa(".mx-scrollcontainer").filter(function (c) { return qsa(":scope > .mx-scrollcontainer-toggleable", c).length; })[0];
      if (side) tb.setAttribute("aria-expanded", side.classList.toggle("mx-scrollcontainer-open") ? "true" : "false");
    }

    // A table's drop-down filter: opens, takes a choice and shows it. Filtering the rows is the design's own script.
    var fi = t.closest(".widget-dropdown-filter-menu-item"), df = t.closest(".widget-dropdown-filter");
    qsa(".widget-dropdown-filter").forEach(function (f) {
      var pop = f.querySelector(".widget-dropdown-filter-popover");
      if (!pop) return;
      if (f === df && fi) {
        qsa(".widget-dropdown-filter-menu-item", f).forEach(function (li) { li.toggleAttribute("data-selected", li === fi); li.setAttribute("aria-selected", li === fi ? "true" : "false"); });
        f.querySelector(".widget-dropdown-filter-toggle").textContent = fi.textContent.trim();
      }
      pop.hidden = !(f === df && !fi && pop.hidden);
      f.toggleAttribute("data-expanded", !pop.hidden);
      f.setAttribute("aria-expanded", pop.hidden ? "false" : "true");
      size();
    });

    // Combo box: the input opens and closes the menu; an item becomes the value.
    var item = t.closest(".widget-combobox-item");
    var cbIn = !item && t.closest(".widget-combobox-input-container");
    var cb = (item || cbIn) && (item || cbIn).closest(".widget-combobox");
    // a click anywhere else closes every open combo box menu, as the widget does
    qsa(".widget-combobox").forEach(function (other) {
      if (other === cb || other.contains(t)) return;
      var m = other.querySelector(".widget-combobox-menu"), b = other.querySelector(".widget-combobox-input-container");
      if (m && !m.classList.contains("widget-combobox-menu-hidden")) {
        m.classList.add("widget-combobox-menu-hidden");
        if (b) b.classList.remove("widget-combobox-input-container-active");
        size();
      }
    });
    if (cb) {
      var menu = cb.querySelector(".widget-combobox-menu"), box = cb.querySelector(".widget-combobox-input-container");
      var open = item ? false : menu && menu.classList.contains("widget-combobox-menu-hidden");
      if (item) {
        qsa(".widget-combobox-item", cb).forEach(function (li) {
          var on = li === item;
          li.classList.toggle("widget-combobox-item-selected", on);
          li.setAttribute("aria-selected", on ? "true" : "false");
        });
        var cap = cb.querySelector(".widget-combobox-caption-text");
        if (cap) cap.textContent = item.textContent.trim();
        var ph = cb.querySelector("[class*='widget-combobox-placeholder-']");
        if (ph) ph.classList.remove("widget-combobox-placeholder-empty");
      }
      if (menu) menu.classList.toggle("widget-combobox-menu-hidden", !open);
      if (box) box.classList.toggle("widget-combobox-input-container-active", !!open);
      size();
    }
  });
  send({ type: "ready" });
})();
`;
