#!/usr/bin/env node
// Builds the Gate 1 page: the plain-language summary, the designs of the part of the screen that
// changes (each in its own frame, styled by the app's own compiled theme), the open questions, and
// one "Copy answers" button. The same file is rebuilt every round until Josh approves.
//
//   node build-gate1-page.mjs <page.json> <out.html> [--theme <compiled theme .css>] [--css <more .css>]...
//                             [--web <folder>]... [--all-fonts]
//
// page.json: see ../reference/page.md. Designs are authored HTML (the markup Mendix renders, from
// ../reference/widget-markup.md). --theme is the CSS compile-theme.mjs writes; it is required when the
// page has a design. --css adds more CSS after it (a pluggable widget's own .css). --web names a folder
// the theme's url()s resolve against (the app's deployment/web); fonts and small images found there are
// inlined so the page works straight off disk. Fonts: normal-style faces of weight 300-700 only, unless
// --all-fonts.
//
// Scoping: each design is an <iframe srcdoc> document of its own. The theme CSS is in the page once and
// is handed to every frame by postMessage, so it styles the designs and never touches the page around them.
//
// Prints one line per check (passed / failed / note) and exits 1 when the page can't be built.

import fs from "node:fs";
import path from "node:path";
import { PAGE_CSS, PAGE_SCRIPT, FRAME_HELPER } from "./gate1-page-parts.mjs";

const argv = process.argv.slice(2);
const pos = [];
const opt = { css: [], web: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--theme") opt.theme = argv[++i];
  else if (a === "--css") opt.css.push(argv[++i]);
  else if (a === "--web") opt.web.push(argv[++i]);
  else if (a === "--all-fonts") opt.allFonts = true;
  else pos.push(a);
}
const [inPath, outPath] = pos;
if (!inPath || !outPath) {
  console.error("usage: node build-gate1-page.mjs <page.json> <out.html> [--theme file.css] [--css file.css]... [--web folder]... [--all-fonts]");
  process.exit(2);
}

const fail = (msg) => { console.log(`failed  ${msg}`); process.exit(1); };
const note = (msg) => console.log(`note    ${msg}`);
const pass = (msg) => console.log(`passed  ${msg}`);

let page;
try { page = JSON.parse(fs.readFileSync(inPath, "utf8")); } catch (e) { fail(`read ${inPath}: ${e.message}`); }
if (!page || typeof page !== "object" || Array.isArray(page)) fail(`${inPath} is not a JSON object`);

// ---- the page's content ----------------------------------------------------------------------------
const arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null || x === "" ? [] : [x]);
const str = (x) => (typeof x === "string" ? x.trim() : "");
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
// Ids go into attributes, selectors and the frame's script: letters, digits, _ and - only.
const ID_RE = /^[A-Za-z0-9_-]+$/;
if (!str(page.title)) fail('page has no "title" (the plain-language headline)');
if (!str(page.kind)) fail('page has no "kind" ("Bug" or "Feature", optionally with a few words after)');
const summary = arr(page.summary).map(str).filter(Boolean);
if (!summary.length) fail('page has no "summary" paragraphs');
const round = Number.isInteger(page.round) && page.round > 0 ? page.round : 1;

// One line of text: newlines would let a label forge a line in the copied answers.
const oneLine = (x, what) => { if (/[\r\n\u2028\u2029]/.test(x)) fail(`${what} must be one line (no line breaks)`); };
const idOf = (x, fallback, what) => {
  if (x === undefined || x === null || x === "") return fallback;
  if (typeof x !== "string") fail(`${what} id must be a string, not ${JSON.stringify(x)}`);
  return x.trim() || fallback;
};
if (page.designs !== undefined && !Array.isArray(page.designs)) fail('"designs" must be a list');
if (page.questions !== undefined && !Array.isArray(page.questions)) fail('"questions" must be a list');
arr(page.designs).forEach((d, i) => { if (!isObj(d)) fail(`design ${i + 1} is not an object`); });
const designs = arr(page.designs).map((d, i) => ({ ...d, id: idOf(d.id, String.fromCharCode(65 + i), `design ${i + 1}'s`) }));
const ids = new Set();
for (const d of designs) {
  if (!ID_RE.test(d.id)) fail(`design id "${d.id}" may hold only letters, digits, _ and -`);
  if (ids.has(d.id)) fail(`two designs have the id "${d.id}"`);
  ids.add(d.id);
  if (!str(d.title)) fail(`design ${d.id} has no "title"`);
  oneLine(d.title, `design ${d.id}'s title`);
  if (!str(d.markup)) fail(`design ${d.id} has no "markup"`);
  if (/<script\b/i.test(d.markup)) {
    d.markup = d.markup.replace(/<script\b[\s\S]*?<\/script\s*>/gi, "");
    note(`design ${d.id}: a script tag in the markup was removed; put behaviour in "script"`);
  }
}
const recommendedDesigns = designs.filter((d) => d.recommended === true);
if (recommendedDesigns.length > 1) fail("more than one design is marked recommended");
if (designs.length > 1 && !recommendedDesigns.length) note("several designs and none marked recommended: nothing is preselected; mark the one you'd pick");

arr(page.questions).forEach((q, i) => { if (!isObj(q)) fail(`question ${i + 1} is not an object`); });
const questions = arr(page.questions).map((q, i) => ({ ...q, id: idOf(q.id, `Q${i + 1}`, `question ${i + 1}'s`) }));
const qids = new Set();
for (const q of questions) {
  if (!ID_RE.test(q.id)) fail(`question id "${q.id}" may hold only letters, digits, _ and -`);
  if (qids.has(q.id)) fail(`two questions have the id "${q.id}" (an unnamed question is Q<its position>)`);
  qids.add(q.id);
  if (!str(q.text)) fail(`question ${q.id} has no "text"`);
  oneLine(q.text, `question ${q.id}'s text`);
  const options = arr(q.options);
  if (!options.length) fail(`question ${q.id} has no options`);
  const rec = options.filter((o) => o && o.recommended === true);
  if (rec.length !== 1) fail(`question ${q.id} must mark exactly one option "recommended": true (it has ${rec.length})`);
  const labels = new Set();
  for (const o of options) {
    if (!str(o && o.label)) fail(`question ${q.id} has an option with no "label"`);
    oneLine(o.label, `question ${q.id}'s option "${str(o.label)}"`);
    if (str(o.label).toLowerCase() === "not sure, ticket it") fail(`question ${q.id}: "Not sure, ticket it" is added by the page; don't list it as an option`);
    if (labels.has(str(o.label))) fail(`question ${q.id} has two options labelled "${str(o.label)}"`);
    labels.add(str(o.label));
  }
}
const designOpen = designs.length > 1;
const nothingOpen = !designOpen && questions.length === 0;
// "approval" is Josh's recorded answer, the field Gate 2 reads:
//   { "answer": "approved" | "approved-auto-approve", "round": N, "at": "<ISO date>" }. Absent = not approved yet.
const APPROVALS = { approved: "Approved", "approved-auto-approve": "Approved, auto-approve" };
let approvedAs = null;
if (page.approval !== undefined) {
  const ap = page.approval;
  if (!isObj(ap) || typeof ap.answer !== "string" || !Object.hasOwn(APPROVALS, ap.answer)) fail(`"approval" must be { "answer": "approved" | "approved-auto-approve", "round": N, "at": "<ISO date>" }, not ${JSON.stringify(ap)}`);
  if (!Number.isInteger(ap.round) || ap.round < 1 || ap.round > round) fail(`"approval.round" must be the round Josh approved in: a whole number from 1 to this page's round (${round})`);
  const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;
  if (typeof ap.at !== "string" || !ISO.test(ap.at) || Number.isNaN(Date.parse(ap.at))) fail('"approval.at" must be an ISO date, e.g. "2026-11-13T17:40:00Z"');
  approvedAs = APPROVALS[ap.answer];
}
if (approvedAs && !nothingOpen) fail('"approval" is recorded but there are still open questions or more than one design');
// "offerApproval" overrides when the approval choice shows; by default exactly when nothing is open.
const approval = !approvedAs && (page.offerApproval === undefined ? nothingOpen : page.offerApproval === true);
if (approval && !nothingOpen) fail('"offerApproval" is on but there are still open questions or more than one design');
pass(`${designs.length} design(s), ${questions.length} open question(s), round ${round}${approval ? ", approval offered" : ""}${approvedAs ? `, ${approvedAs.toLowerCase()}` : ""}`);

// ---- the theme -------------------------------------------------------------------------------------
let themeCss = "";
const fontLinks = new Set();
if (designs.length) {
  if (!opt.theme) fail("the page has a design but no --theme: designs are styled by the app's compiled theme (compile-theme.mjs)");
  let raw;
  try { raw = fs.readFileSync(opt.theme, "utf8"); } catch (e) { fail(`read theme ${opt.theme}: ${e.message}`); }
  for (const extra of opt.css) {
    try { raw += "\n" + fs.readFileSync(extra, "utf8"); } catch (e) { fail(`read css ${extra}: ${e.message}`); }
  }
  themeCss = prepareCss(raw);
  pass(`theme: ${path.resolve(opt.theme)}${opt.css.length ? ` + ${opt.css.length} more file(s)` : ""}, ${Math.round(Buffer.byteLength(themeCss) / 1024)} KB after inlining`);
} else if (opt.theme) {
  note("no designs on this page, so the theme is not included");
}

function prepareCss(css) {
  const stats = { fonts: 0, facesDropped: 0, images: 0, unresolved: new Set(), remote: 0, big: 0, localImports: 0 };
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (css.charCodeAt(0) === 0xfeff) css = css.slice(1);
  // @import: Google Fonts become <link>s in each frame; anything else would load from elsewhere, so it goes.
  css = css.replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?[^;]*;/g, (m, url) => {
    if (/^https:\/\/fonts\.googleapis\.com\//.test(url)) fontLinks.add(url);
    else if (/^(https?:)?\/\//i.test(url)) stats.remote++;
    else stats.localImports++; // a compiled theme has its own imports resolved already; one left over can't load off disk
    return "";
  });
  const resolve = (ref) => {
    const clean = ref.replace(/[?#].*$/, "").replace(/^\.?\//, "").replace(/^\//, "");
    let rel;
    try { rel = decodeURIComponent(clean); } catch { rel = clean; }
    for (const dir of opt.web) {
      const p = path.join(dir, rel);
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    }
    return null;
  };
  const MIME = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2", svg: "image/svg+xml", png: "image/png",
    gif: "image/gif", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
  const dataUri = (file) => `data:${MIME[path.extname(file).slice(1).toLowerCase()] || "application/octet-stream"};base64,${fs.readFileSync(file).toString("base64")}`;
  // Fonts: rebuild each @font-face's src from the best format found on disk.
  css = css.replace(/@font-face\s*\{([^}]*)\}/g, (m, body) => {
    const weight = (body.match(/font-weight\s*:\s*([^;]+)/) || [])[1];
    const style = (body.match(/font-style\s*:\s*([^;]+)/) || [])[1];
    // A weight or a variable font's range ("100 900"); kept when it reaches into 300-700.
    const ws = String(weight || "400").trim().split(/\s+/).map((x) => (/^bold(er)?$/i.test(x) ? 700 : /^(normal|lighter)$/i.test(x) ? 400 : Number(x))).filter((n) => n > 0);
    const lo = ws.length ? Math.min(...ws) : 400, hi = ws.length ? Math.max(...ws) : 400;
    if (!opt.allFonts && ((style && /italic|oblique/i.test(style)) || hi < 300 || lo > 700)) { stats.facesDropped++; return ""; }
    const urls = [...body.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((x) => x[1]);
    const rank = { woff2: 0, woff: 1, ttf: 2, otf: 3 };
    const found = urls.filter((u) => !/^data:/.test(u))
      .map((u) => ({ u, ext: path.extname(u.replace(/[?#].*$/, "")).slice(1).toLowerCase() }))
      .filter((x) => x.ext in rank).sort((a, b) => rank[a.ext] - rank[b.ext])
      .map((x) => ({ ...x, file: resolve(x.u) })).find((x) => x.file);
    if (urls.some((u) => /^data:/.test(u))) return m;
    if (!found) { urls.forEach((u) => stats.unresolved.add(u)); return m; }
    stats.fonts++;
    const fmt = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" }[found.ext];
    return `@font-face{${body.replace(/src\s*:[^;]*;?/g, "")};src:url("${dataUri(found.file)}") format("${fmt}");}`;
  });
  // Other url()s: small local files are inlined; remote ones (other than Google Fonts) are dropped.
  css = css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (m, q, ref) => {
    if (/^data:/i.test(ref) || ref.startsWith("#")) return m;
    if (/^(https?:)?\/\//i.test(ref)) {
      if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(ref)) return m;
      stats.remote++;
      return 'url("data:,")';
    }
    const file = resolve(ref);
    if (!file) { stats.unresolved.add(ref); return m; }
    if (fs.statSync(file).size > 200 * 1024) { stats.big++; return m; }
    stats.images++;
    return `url("${dataUri(file)}")`;
  });
  pass(`theme files inlined: ${stats.fonts} font face(s), ${stats.images} image(s)${opt.web.length ? "" : " (no --web folder given)"}`);
  if (stats.facesDropped) note(`${stats.facesDropped} italic or very light/heavy font face(s) left out (--all-fonts keeps them)`);
  if (stats.unresolved.size) note(`${stats.unresolved.size} theme file(s) not found under --web, left as they were: ${[...stats.unresolved].slice(0, 4).join(", ")}${stats.unresolved.size > 4 ? " …" : ""}`);
  if (stats.remote) note(`${stats.remote} reference(s) to another site removed (the page loads nothing but Google Fonts)`);
  if (stats.big) note(`${stats.big} image(s) over 200 KB not inlined`);
  if (stats.localImports) note(`${stats.localImports} local @import(s) removed (pass that file with --css instead)`);
  return css;
}

// ---- fidelity lint: classes in the designs that the theme doesn't have ----------------------------
if (designs.length) {
  const known = new Set([...themeCss.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
  for (const d of designs) {
    for (const m of String(d.css || "").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) known.add(m[1]);
    const used = [...String(d.markup).matchAll(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].flatMap((m) => (m[1] ?? m[2]).split(/\s+/)).filter(Boolean);
    // mx-name-* is the widget's name, and the theme rarely styles every Mendix structural class (row, tr, …): those are expected
    const missing = [...new Set(used.filter((c) => !known.has(c) && !/^mx-name-/.test(c)))];
    if (missing.length) note(`design ${d.id}: ${missing.length} class(es) the theme doesn't style (expected for some of Mendix's own structural classes; anything made up needs the design's css): ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? " …" : ""}`);
    if (!/\bdata-g1-changed\b/.test(d.markup)) note(`design ${d.id}: nothing is marked data-g1-changed, so the page can't outline what changes`);
    if (/\bstyle\s*=/.test(d.markup)) note(`design ${d.id}: uses style attributes; fine where Mendix writes them (a widget's Style, the client's inline sizes), not as a shortcut`);
  }
}

// ---- assemble ---------------------------------------------------------------------------------------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const jsonForScript = (v) => JSON.stringify(v).replace(/</g, String.fromCharCode(92) + "u003c"); // JSON.parse reads it back; no "<" survives to end the block
// Raw text going into a script element: neither a closing tag nor "<!--" may appear as written.
const scriptSafe = (t) => String(t).replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const ticket = str(page.ticket);
const eyebrow = [ticket, "Gate 1", `round ${round}`, approvedAs ? approvedAs.toLowerCase() : approval ? "waiting for your approval" : "waiting for your answers"].filter(Boolean).join(" · ");
const kind = str(page.kind);
const kindClass = /^bug\b/i.test(kind) ? "kind bug" : "kind";

const para = (t) => `<p>${esc(t)}</p>`;
const list = (items) => `<ul class="plain">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
const outside = arr(page.outside).map(str).filter(Boolean);
const settled = arr(page.settled).filter((s) => s && (str(s.topic) || str(s.answer)));
const moved = str(page.moved);

const designSection = designs.length ? `
  <section class="designs" aria-labelledby="h-design">
    <div class="sect-head">
      <h2 id="h-design">${designs.length > 1 ? "Designs" : "The design"}</h2>
      <label class="mark"><input type="checkbox" id="mark" checked> Outline what changes</label>
    </div>
    <p class="muted">${esc(str(page.designNote) || (designs.length > 1
      ? "Each design shows only the part of the screen that changes, in place, styled by the app itself. Click around: the buttons, tabs and popups work. Pick one and say what you would change."
      : "This shows only the part of the screen that changes, in place, styled by the app itself. Click around: the buttons, tabs and popups work."))}</p>
    ${designs.map((d) => `
    <article class="design" id="design-${esc(d.id)}">
      <header class="design-head">
        <h3><span class="letter">${esc(d.id)}</span> ${esc(d.title)}${d.recommended === true && designs.length > 1 ? ' <span class="rec">Recommended</span>' : ""}</h3>
        ${str(d.summary) ? `<p>${esc(d.summary)}</p>` : ""}
      </header>
      <div class="frame-wrap"><div class="frame-slot" data-design="${esc(d.id)}"></div></div>
      <p class="frame-error" data-error-for="${esc(d.id)}" hidden></p>
      ${arr(d.good).length || arr(d.watchOut).length ? `<div class="pros">
        ${arr(d.good).length ? `<div><h4>Good</h4>${list(arr(d.good).map(str))}</div>` : ""}
        ${arr(d.watchOut).length ? `<div><h4>Watch out</h4>${list(arr(d.watchOut).map(str))}</div>` : ""}
      </div>` : ""}
      <div class="pick">
        ${designs.length > 1 ? `<label class="opt"><input type="radio" name="design" value="${esc(d.id)}"${d.recommended === true ? " checked" : ""}><span>Pick design ${esc(d.id)}</span></label>` : ""}
        <textarea class="note" data-design-note="${esc(d.id)}" aria-label="Your notes on design ${esc(d.id)}" placeholder="Notes on design ${esc(d.id)}: what to change, keep or drop (optional)"></textarea>
      </div>
    </article>`).join("")}
    ${designs.length > 1 ? `<label class="opt none"><input type="radio" name="design" value="none"><span>None of these, see my notes</span></label>` : ""}
  </section>` : "";

const questionSection = `
  <section aria-labelledby="h-q">
    <h2 id="h-q">${approval || approvedAs ? "Your call" : "Questions"}</h2>
    ${approvedAs ? `<p class="approved"><b>${esc(approvedAs)}</b> in round ${page.approval.round}, ${esc(page.approval.at.slice(0, 10))}.</p>` : questions.length ? "" : `<p class="muted">${esc(str(page.noQuestionsNote) || (approval ? "Nothing is open. Approve, or say what still needs to change." : "None open."))}</p>`}
    ${questions.map((q, qi) => `
    <fieldset class="q" data-q="${esc(q.id)}">
      <legend>${esc(q.id)}. ${esc(q.text)}</legend>
      ${str(q.why) ? `<p class="why">${esc(q.why)}</p>` : ""}
      ${arr(q.options).map((o, oi) => `<label class="opt"><input type="radio" name="q-${qi}" value="${esc(o.label)}"${o.recommended === true ? " checked" : ""}><span>${esc(o.label)}${o.recommended === true ? ' <span class="rec">Recommended</span>' : ""}${str(o.detail) ? `<small>${esc(o.detail)}</small>` : ""}</span></label>`).join("")}
      <label class="opt"><input type="radio" name="q-${qi}" value="Not sure, ticket it"><span>Not sure, ticket it</span></label>
      <textarea class="note" data-q-note="${esc(q.id)}" data-qi="${qi}" aria-label="Comment on ${esc(q.id)}" placeholder="Comment (optional)"></textarea>
    </fieldset>`).join("")}
    ${approval ? `
    <fieldset class="q" id="approval">
      <legend>Approve Gate 1?</legend>
      <label class="opt"><input type="radio" name="approval" value="Approved" checked><span>Approved</span></label>
      <label class="opt"><input type="radio" name="approval" value="Approved, auto-approve"><span>Approved, auto-approve <small>The plan goes through without stopping and the review runs at the level I recommend, unless the plan finds something this page never mentioned.</small></span></label>
      <label class="opt"><input type="radio" name="approval" value="Not yet, see my comment"><span>Not yet, see my comment</span></label>
      <textarea class="note" id="approval-note" aria-label="Comment on the approval" placeholder="Comment (optional)"></textarea>
    </fieldset>` : ""}
  </section>`;

const designData = designs.map((d) => ({
  id: d.id,
  title: str(d.title),
  html: frameDoc(d),
  width: isObj(d.frame) && d.frame.width === "auto" ? "auto" : Number(d.frame && d.frame.width) > 0 ? Number(d.frame.width) : 1024,
  minHeight: Number(d.frame && d.frame.minHeight) > 0 ? Number(d.frame.minHeight) : 120,
}));

function frameDoc(d) {
  const pageClass = str(isObj(d.frame) ? d.frame.pageClass : "");
  const markup = pageClass ? `<div class="mx-page ${esc(pageClass)}">${d.markup}</div>` : d.markup;
  const script = str(d.script);
  const userScript = script
    ? `<script>try{(function(root){\n${scriptSafe(script)}\n})(document.getElementById("g1-root"))}catch(e){window.__g1err=String(e&&e.message||e)}</script>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${[...fontLinks].map((u) => `<link rel="stylesheet" href="${esc(u)}">`).join("")}
<style id="g1-frame">#g1-root{display:flow-root;padding:16px}[data-g1-changed]{outline:2px dashed #c2185b;outline-offset:4px}html.g1-nomark [data-g1-changed]{outline:none}[data-g1-popup][hidden]{display:none!important}[data-g1-popup] .mx-underlay{left:0}</style>
${str(d.css) ? `<style id="g1-design">${d.css.replace(/<\/style/gi, "<\\/style")}</style>` : ""}
</head><body><div id="g1-root">${markup}</div>
<script>${FRAME_HELPER.replace("__ID__", () => jsonForScript(d.id))}</script>${userScript}
<script>if(window.__g1err)parent.postMessage.call(parent,{g1:1,id:${jsonForScript(d.id)},type:"error",msg:window.__g1err},"*")</script>
</body></html>`;
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc([ticket, "Gate 1"].filter(Boolean).join(" "))}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Condensed:wght@600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap">
<style>
${PAGE_CSS}
</style>
</head>
<body>
<main>
  <header class="top">
    <span class="eyebrow">${esc(eyebrow)}</span>
    <h1>${esc(page.title)}</h1>
    <span class="${kindClass}">${esc(kind)}</span>
  </header>
  <section class="summary" aria-label="Summary">
    ${summary.map(para).join("\n    ")}
    ${moved ? `<p class="moved"><b>Where my reading has moved:</b> ${esc(moved)}</p>` : ""}
  </section>
  ${outside.length ? `<section aria-labelledby="h-out"><h2 id="h-out">What changes outside the app</h2>${list(outside)}</section>` : ""}
  ${settled.length ? `<section aria-labelledby="h-set"><h2 id="h-set">Settled so far</h2><ul class="settled">${settled.map((s) => `<li><b>${esc(s.topic)}</b><span>${esc(s.answer)}</span></li>`).join("")}</ul></section>` : ""}
  ${designSection}
  ${questionSection}
  <section aria-labelledby="h-notes">
    <h2 id="h-notes">Anything else</h2>
    <textarea class="note" id="notes" aria-label="Anything else" placeholder="Notes for me (optional)"></textarea>
    <div class="actions"><button type="button" id="copy">Copy answers</button><span id="status" role="status"></span></div>
    <textarea id="out" hidden readonly aria-label="Answers to copy"></textarea>
  </section>
</main>
<script type="application/json" id="g1-data">${jsonForScript({ ticket, round, designs: designData, questions: questions.map((q) => ({ id: q.id, text: str(q.text) })), offerApproval: approval })}</script>
<script type="text/plain" id="g1-theme">${scriptSafe(themeCss)}</script>
<script type="application/json" id="g1-fonts">${jsonForScript([...fontLinks])}</script>
<script>
${PAGE_SCRIPT}
</script>
</body>
</html>
`;

try {
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, html);
} catch (e) { fail(`write ${outPath}: ${e.message}`); }
const kb = Math.round(Buffer.byteLength(html) / 1024);
if (kb > 15 * 1024) note(`the page is ${kb} KB; a browser opens it, but think about fewer designs or --web without --all-fonts`);
pass(`page written: ${path.resolve(outPath)} (${kb} KB)`);
