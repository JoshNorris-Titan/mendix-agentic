// Builds the design page: each design of the part of the screen that changes, in its own frame, styled by the app's own
// compiled theme, with any questions, an approval choice and one "Copy answers" button. Rebuilt until it's approved.
//
//   node build-page.mjs <the Mendix app's folder> <work folder>
//
// Reads page.json in the work folder (see ../reference/page.md) and writes design.html beside it, then has look.mjs put pictures
// of every design in pictures/. The app's folder is only read: its compiled theme, fonts, images and widget styles go into the
// page, so it works straight off disk.
//
// Each design is an <iframe srcdoc> document of its own. The theme is in the page once and is handed to every frame by
// postMessage, so it styles the designs and never touches the page around them.
//
// One component (a page, a pop-up, a menu...) is shown straight on the page; several get a tab each, with their own
// designs, questions and approval.
//
// Prints one line per check (passed / failed / note) and exits 1 when the page can't be built.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findTheme } from "./theme.mjs";
import { PAGE_CSS, PAGE_SCRIPT, FRAME_HELPER } from "./page-parts.mjs";
import { ICONS, drawIcons } from "./icons.mjs";

const [appArg, workArg] = process.argv.slice(2);
if (!appArg || !workArg || process.argv.length > 4) {
  console.error("usage: node build-page.mjs <the Mendix app's folder> <work folder>");
  process.exit(2);
}
const app = path.resolve(appArg), work = path.resolve(workArg);
const inPath = path.join(work, "page.json"), outPath = path.join(work, "design.html");

const failAll = (msg) => { console.log(`failed  ${msg}`); process.exit(1); }, fail = failAll;
const noteAll = (msg) => console.log(`note    ${msg}`), note = noteAll;
const pass = (msg) => console.log(`passed  ${msg}`);

if (!fs.existsSync(path.join(app, "themesource"))) fail(`${app} isn't a Mendix app's folder (the one with its .mpr file)`);
{
  const inside = path.relative(app, work);
  if (!inside || (!inside.startsWith("..") && !path.isAbsolute(inside))) fail("the work folder is inside the Mendix app's folder; use one outside it");
}

let page;
try { page = JSON.parse(fs.readFileSync(inPath, "utf8").replace(/^\uFEFF/, "")); } catch (e) { fail(`read ${inPath}: ${e.message}`); }
if (!page || typeof page !== "object" || Array.isArray(page)) fail(`${inPath} is not a JSON object`);

// ---- the page's content ----------------------------------------------------------------------------
const arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null || x === "" ? [] : [x]);
const str = (x) => (typeof x === "string" ? x.trim() : "");
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
// Longer pieces can sit in files of their own: "@name.html" is that file's text, and "@designs-1.json" in "designs" is its list.
const fromFile = (x) => {
  if (typeof x !== "string" || !/^@[^\s<>]+$/.test(x.trim())) return x;
  const file = path.resolve(work, x.trim().slice(1));
  try { return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""); } catch (e) { return fail(`read ${file}: ${e.message}`); }
};
const parts = (d) => (isObj(d) ? { ...d, markup: fromFile(d.markup), script: fromFile(d.script), css: fromFile(d.css) } : d);
const listed = (list) => (Array.isArray(list) ? list.flatMap((d) => {
  if (typeof d !== "string") return [parts(d)];
  let got;
  try { got = JSON.parse(fromFile(d)); } catch (e) { fail(`"${d}" in "designs": ${e.message}`); }
  return arr(got).map(parts);
}) : list);
// Shared by today's screen and every design: script and css put in first, and "around", the markup a design sits in.
if (page.shared !== undefined && !isObj(page.shared)) fail('"shared" must be an object');
const shared = { script: str(fromFile(page.shared?.script)), css: str(fromFile(page.shared?.css)), around: str(fromFile(page.shared?.around)) };
if (shared.around && shared.around.split("{{design}}").length !== 2) fail('"shared.around" must hold {{design}} once, where each design goes');
const wrapped = (d) => (shared.around && d.around !== false && str(d.markup) ? { ...d, markup: shared.around.replace("{{design}}", () => d.markup) } : d);
// Ids go into attributes, selectors and the frame's script: letters, digits, _ and - only.
const ID_RE = /^[A-Za-z0-9_-]+$/;
if (!str(page.title)) fail('page has no "title" (the plain-language headline)');
const summary = arr(page.summary).map(str).filter(Boolean);
if (!summary.length) fail('page has no "summary" paragraphs');
// One line of text: newlines would let a label forge a line in the copied answers.
const oneLine = (x, what) => { if (/[\r\n\u2028\u2029]/.test(x)) fail(`${what} must be one line (no line breaks)`); };
const idOf = (x, fallback, what) => {
  if (x === undefined || x === null || x === "") return fallback;
  if (typeof x !== "string") fail(`${what} id must be a string, not ${JSON.stringify(x)}`);
  return x.trim() || fallback;
};
// Several components: "components": [{ "name", "note", "designs", "questions", "approved" }]. One: the same fields on the page itself.
const many = page.components !== undefined;
if (many && (!Array.isArray(page.components) || !page.components.length || !page.components.every(isObj))) fail('"components" must be a list of objects, one per tab');
if (many && ["today", "designs", "questions", "approved", "designNote"].some((k) => page[k] !== undefined)) fail('with "components", each component carries its own "today", "designs", "questions", "approved" and "note"; take them off the page itself');
const components = (many ? page.components : [{ ...page, name: "", note: page.designNote }]).map(readComponent);
const tabbed = components.length > 1;
{
  const names = components.map((c) => c.name.toLowerCase());
  if (new Set(names).size !== names.length) fail("two components have the same name");
}

function readComponent(page, ci) {
const name = str(page.name);
if (many && !name) failAll(`component ${ci + 1} has no "name" (what its tab says)`);
oneLine(name, `component ${ci + 1}'s name`);
const at = name ? `${name}: ` : "";
const fail = (msg) => failAll(at + msg), note = (msg) => noteAll(at + msg);
if (!Array.isArray(page.designs) || !page.designs.length) fail('needs at least one design in "designs"');
page = { ...page, today: parts(page.today), designs: listed(page.designs) };
if (page.questions !== undefined && !Array.isArray(page.questions)) fail('"questions" must be a list');
arr(page.designs).forEach((d, i) => { if (!isObj(d)) fail(`design ${i + 1} is not an object`); });
const designs = arr(page.designs).map(wrapped).map((d, i) => ({ ...d, id: idOf(d.id, String.fromCharCode(65 + i), `design ${i + 1}'s`) })).map((d) => ({ ...d, key: `t${ci}-${d.id}`, label: `${at}design ${d.id}` }));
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
// Today's screen, shown above the designs: a view to compare with, never one to pick.
let today = null;
if (page.today !== undefined && page.today !== null) {
  if (!isObj(page.today)) fail('"today" must be an object like a design');
  if (!str(page.today.markup)) fail('"today" has no "markup"');
  if (/<script\b/i.test(page.today.markup)) fail('"today" has a script tag in its markup; put behaviour in "script"');
  if (/\bdata-ux-changed\b/.test(page.today.markup)) fail('"today" marks something data-ux-changed; nothing in it has changed');
  if (ids.has("today")) fail('a design can\'t have the id "today"');
  today = { ...wrapped(page.today), id: "today", key: `t${ci}-today`, title: "Today's screen", label: `${at}today's screen`, isToday: true };
}
for (const d of today ? [today, ...designs] : designs) checkTries(d, (m) => fail(`${d.label}: ${m}`));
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
    if (str(o.label).toLowerCase() === "not sure") fail(`question ${q.id}: "Not sure" is added by the page; don't list it as an option`);
    if (labels.has(str(o.label))) fail(`question ${q.id} has two options labelled "${str(o.label)}"`);
    labels.add(str(o.label));
  }
}
const designOpen = designs.length > 1;
const approved = page.approved === true;
if (approved && (designOpen || questions.length)) fail('"approved" is set but there are still open questions or more than one design: move each answered question to "settled" and keep only the picked design');
pass(`${at}${designs.length} design(s), ${questions.length} open question(s)${approved ? ", approved" : ""}`);
return { key: `t${ci}`, name, note: str(page.note), today, designs, questions, approved };
}
// What look.mjs acts out: "tries": [{ "name": "Search", "steps": [{ "type": "Full name", "text": "maria" }, { "expect": "2 of 18" }] }]
function checkTries(d, fail) {
  if (d.tries === undefined) return;
  if (!Array.isArray(d.tries)) fail('"tries" must be a list');
  d.tries.forEach((t, i) => {
    if (!isObj(t) || !Array.isArray(t.steps) || !t.steps.length) fail(`try ${i + 1} needs "steps", a list`);
    t.steps.forEach((s, j) => {
      const does = isObj(s) ? ["type", "click", "press", "expect", "gone"].filter((k) => str(s[k])) : [];
      if (does.length !== 1) fail(`try ${i + 1}, step ${j + 1} must be one of "type" (with "text"), "click", "press", "expect" or "gone"`);
      if (does[0] === "type" && typeof s.text !== "string") fail(`try ${i + 1}, step ${j + 1} has no "text" to type`);
    });
  });
}
const designs = components.flatMap((c) => (c.today ? [c.today, ...c.designs] : c.designs));
const allApproved = components.every((c) => c.approved);

// ---- the theme -------------------------------------------------------------------------------------
const fontLinks = new Set();
const web = path.join(app, "deployment", "web");
const MIME = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2", svg: "image/svg+xml", png: "image/png",
  gif: "image/gif", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const dataUri = (file) => `data:${MIME[path.extname(file).slice(1).toLowerCase()] || "application/octet-stream"};base64,${fs.readFileSync(file).toString("base64")}`;
// A file the css or a design names: from beside its own css first, then from the app's web folders.
const resolve = (ref, own) => {
  const clean = ref.replace(/[?#].*$/, "");
  let rel;
  try { rel = decodeURIComponent(clean); } catch { rel = clean; }
  for (const p of [own && path.join(own, rel), ...[web, path.join(web, "widgets"), path.join(app, "theme-cache", "web"), path.join(app, "theme", "web")].map((d) => path.join(d, rel.replace(/^(\.?\/)+/, "")))]) {
    if (p && fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
};
// A frame grows to fit its design, so 100vh would chase it forever: a screen here is always 700px high.
const fixedVh = (css) => css.replace(/(?<=[\s:(,])(-?[\d.]+)[dsl]?vh\b/g, "calc($1 * 7px)");

const missing = new Set();
let themeCss;
{
  const theme = findTheme(app);
  if (theme.error) fail(theme.error);
  if (theme.note) note(theme.note);
  themeCss = prepareCss(theme.css);
  const widgets = path.join(web, "widgets");
  const sheets = fs.existsSync(widgets) ? fs.readdirSync(widgets, { recursive: true }).map(String).filter((f) => f.endsWith(".css")).sort() : [];
  if (!fs.existsSync(widgets)) note("the app hasn't been run here, so its fonts, images and some widgets' styles may be missing. Tell the person: running the app once fixes it");
  for (const f of sheets) themeCss += "\n" + prepareCss(fs.readFileSync(path.join(widgets, f), "utf8"), path.dirname(path.join(widgets, f)));
  pass(`theme: ${theme.from}, with ${sheets.length} widget style file(s)`);
}

function prepareCss(css, own) {
  css = css.replace(/^\uFEFF/, "").replace(/\/\*[\s\S]*?\*\//g, "");
  // @import: Google Fonts become <link>s in each frame; anything else would load from elsewhere, so it goes.
  css = css.replace(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)?[^;]*;/g, (m, a, b, c) => {
    const url = a ?? b ?? c;
    if (/^https:\/\/fonts\.googleapis\.com\//.test(url)) fontLinks.add(url);
    return "";
  });
  // Fonts: rebuild each @font-face's src from the best format found on disk; italic and very light or heavy faces are left out.
  css = css.replace(/@font-face\s*\{([^}]*)\}/g, (m, body) => {
    const weight = (body.match(/font-weight\s*:\s*([^;]+)/) || [])[1];
    const style = (body.match(/font-style\s*:\s*([^;]+)/) || [])[1];
    // A weight or a variable font's range ("100 900"); kept when it reaches into 300-700.
    const ws = String(weight || "400").trim().split(/\s+/).map((x) => (/^bold(er)?$/i.test(x) ? 700 : /^(normal|lighter)$/i.test(x) ? 400 : Number(x))).filter((n) => n > 0);
    const lo = ws.length ? Math.min(...ws) : 400, hi = ws.length ? Math.max(...ws) : 400;
    if ((style && /italic|oblique/i.test(style)) || hi < 300 || lo > 700) return "";
    const urls = [...body.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((x) => x[1]);
    if (urls.some((u) => /^data:/.test(u))) return m;
    const rank = { woff2: 0, woff: 1, ttf: 2, otf: 3 };
    const found = urls.map((u) => ({ u, ext: path.extname(u.replace(/[?#].*$/, "")).slice(1).toLowerCase() }))
      .filter((x) => x.ext in rank).sort((a, b) => rank[a.ext] - rank[b.ext])
      .map((x) => ({ ...x, file: resolve(x.u, own) })).find((x) => x.file);
    if (!found) { if (!urls.some((u) => /^https:\/\/fonts\.gstatic\.com\//.test(u))) urls.forEach((u) => missing.add(u)); return m; }
    const fmt = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" }[found.ext];
    return `@font-face{${body.replace(/src\s*:[^;]*;?/g, "")};src:url("${dataUri(found.file)}") format("${fmt}");}`;
  });
  return fixedVh(inlineUrls(css, own));
}

// Local files go into the page; other sites' files are dropped, apart from Google Fonts.
function inlineUrls(css, own) {
  return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (m, q, ref) => {
    if (/^data:/i.test(ref) || ref.startsWith("#") || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(ref)) return m;
    if (/^(https?:)?\/\//i.test(ref)) return 'url("data:,")';
    const file = resolve(ref, own);
    if (!file) { missing.add(ref); return m; }
    return fs.statSync(file).size > 200 * 1024 ? m : `url("${dataUri(file)}")`;
  });
}

// Pictures a design shows: <img src> as the app's build writes it.
for (const d of designs) {
  const { out, unknown } = drawIcons(d.markup);
  if (unknown.length) fail(`${d.label}: no icon called ${[...new Set(unknown)].join(", ")}; there are ${Object.keys(ICONS).join(", ")}`);
  d.markup = out;
  d.markup = d.markup.replace(/(<img\b[^>]*?\ssrc\s*=\s*)(["'])(.*?)\2/gi, (m, pre, q, ref) => {
    if (/^data:/i.test(ref)) return m;
    const file = /^(https?:)?\/\//i.test(ref) ? null : resolve(ref);
    if (!file) { note(`${d.label}: picture not found in the app's deployment/web: ${ref}`); return m; }
    return `${pre}"${dataUri(file)}"`;
  });
  d.markup = d.markup.replace(/(\sstyle\s*=\s*)(["'])(.*?)\2/gis, (m, pre, q, css) => pre + q + fixedVh(css) + q);
  d.css = fixedVh(inlineUrls([shared.css, str(d.css)].filter(Boolean).join("\n")));
}

// ---- classes nothing styles --------------------------------------------------------------------------
{
  const known = new Set([...themeCss.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
  // Mendix's own classes that no theme styles are all named in the widget guide.
  for (const f of ["widget-markup.md", "widget-markup-more.md"]) {
    try { for (const m of fs.readFileSync(new URL(`../reference/${f}`, import.meta.url), "utf8").matchAll(/[a-zA-Z][\w-]*/g)) known.add(m[0]); } catch { /* the check just says more */ }
  }
  for (const m of JSON.stringify(ICONS).matchAll(/class=\\"([^"\\]*)/g)) m[1].split(/\s+/).forEach((c) => known.add(c));
  for (const d of designs) {
    const own = new Set([...d.css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
    const used = [...d.markup.matchAll(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].flatMap((m) => (m[1] ?? m[2]).split(/\s+/)).filter(Boolean);
    const unstyled = [...new Set(used.filter((c) => !known.has(c) && !own.has(c) && !/^(mx-name-|col(-|$))/.test(c)))];
    if (unstyled.length) note(`${d.label}: nothing styles these classes; check their spelling, or add the design's css if they're new: ${unstyled.slice(0, 8).join(", ")}${unstyled.length > 8 ? " …" : ""}`);
    if (d.isToday) unstyled.forEach((c) => known.add(c)); // said once; the designs drawn from it carry the same ones
    if (!d.isToday && !/\bdata-ux-changed\b/.test(d.markup)) note(`${d.label}: nothing is marked data-ux-changed, so the page can't outline what changes`);
  }
  if (missing.size && fs.existsSync(web)) note(`${missing.size} font or image file(s) the styling names aren't in the app's folder: ${[...missing].slice(0, 3).join(", ")}${missing.size > 3 ? " …" : ""}`);
}

// ---- assemble ---------------------------------------------------------------------------------------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const jsonForScript = (v) => JSON.stringify(v).replace(/</g, String.fromCharCode(92) + "u003c"); // JSON.parse reads it back; no "<" survives to end the block
// Raw text going into a script element: neither a closing tag nor "<!--" may appear as written.
const scriptSafe = (t) => String(t).replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const eyebrow = ["Design", allApproved ? "approved" : components.some((c) => !c.approved && (c.designs.length > 1 || c.questions.length)) ? "waiting for your answers" : "waiting for your approval"].join(" · ");

const para = (t) => `<p>${esc(t)}</p>`;
const list = (items) => `<ul class="plain">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
const topicsOf = (x) => arr(x).filter((s) => s && (str(s.topic) || str(s.answer)));
const settled = topicsOf(page.settled), assumed = topicsOf(page.assumed);
const topics = (items) => `<ul class="settled">${items.map((s) => `<li><b>${esc(s.topic)}</b><span>${esc(s.answer)}</span></li>`).join("")}</ul>`;
const markBox = '<label class="mark"><input type="checkbox" id="mark" checked> Outline what changes</label>';
// More than one screen, today's included: a row of buttons shows one at a time, opening on the design (the recommended one of several).
const firstShown = (c) => c.designs.find((d) => d.recommended === true) || c.designs[0];
const todayArticle = (d, approved, hidden) => !d ? "" : `
    <article class="design today" id="design-${esc(d.key)}"${hidden ? " hidden" : ""}>
      <header class="design-head">
        <h3>Today's screen</h3>
        <p>${esc(str(d.summary) || "How it looks now, to compare with. Drawn from the app, with sample data.")}</p>
      </header>
      <div class="frame-wrap"><div class="frame-slot" data-design="${esc(d.key)}"></div></div>
      <p class="frame-error" data-error-for="${esc(d.key)}" hidden></p>
      ${approved ? "" : `<textarea class="note" data-design-note="${esc(d.key)}" aria-label="Anything wrong with today's screen" placeholder="Does anything here not match your app? (optional)"></textarea>`}
    </article>`;
const buttonName = (d, alone) => d.isToday ? "Today" : alone ? "The design" : `${d.id}. ${d.title.split(":")[0].trim()}`; // the part before a colon is its short name
const hasButtons = (c) => c.designs.length + (c.today ? 1 : 0) > 1;
const switcher = ({ key, today, designs }) => !hasButtons({ today, designs }) ? "" : `
    <div class="views" role="group" aria-label="Show">
      ${(today ? [today, ...designs] : designs).map((d) => `<button type="button" data-show="${esc(d.key)}" data-in="${key}" aria-pressed="${d === firstShown({ designs })}"><b>${esc(buttonName(d, designs.length < 2))}</b>${d.recommended === true && designs.length > 1 ? "<small>Recommended</small>" : ""}</button>`).join("\n      ")}
    </div>`;
const designSection = ({ key, name, note, today, designs, approved }) => `
  <section class="designs" aria-labelledby="h-design-${key}">
    <div class="sect-head">
      <h2 id="h-design-${key}">${tabbed ? esc(name) : designs.length > 1 ? "Designs" : "The design"}</h2>
      ${tabbed ? "" : markBox}
    </div>
    ${note ? `<p class="muted">${esc(note)}</p>` : ""}
    ${switcher({ key, today, designs })}
    ${todayArticle(today, approved, designs.length > 0)}
    ${designs.map((d) => `
    <article class="design" id="design-${esc(d.key)}"${designs.length > 1 && d !== firstShown({ designs }) ? " hidden" : ""}>
      <header class="design-head">
        <h3><span class="letter">${esc(d.id)}</span> ${esc(d.title)}${d.recommended === true && designs.length > 1 ? ' <span class="rec">Recommended</span>' : ""}</h3>
        ${str(d.summary) ? `<p>${esc(d.summary)}</p>` : ""}
      </header>
      <div class="frame-wrap"><div class="frame-slot" data-design="${esc(d.key)}"></div></div>
      <p class="frame-error" data-error-for="${esc(d.key)}" hidden></p>
      ${arr(d.good).length || arr(d.watchOut).length ? `<div class="pros">
        ${arr(d.good).length ? `<div><h4>Good</h4>${list(arr(d.good).map(str))}</div>` : ""}
        ${arr(d.watchOut).length ? `<div><h4>Watch out</h4>${list(arr(d.watchOut).map(str))}</div>` : ""}
      </div>` : ""}
      ${approved ? "" : `<div class="pick">
        <textarea class="note" data-design-note="${esc(d.key)}" aria-label="Your notes on design ${esc(d.id)}" placeholder="Notes on design ${esc(d.id)}: what to change, keep or drop (optional)"></textarea>
      </div>`}
    </article>`).join("")}
    ${designs.length > 1 ? `<fieldset class="q">
      <legend>Which one?</legend>
      ${designs.map((d) => `<label class="opt"><input type="radio" name="design-${key}" value="${esc(d.id)}"${d.recommended === true ? " checked" : ""}><span>${esc(d.id)}. ${esc(d.title)}${d.recommended === true ? ' <span class="rec">Recommended</span>' : ""}</span></label>`).join("\n      ")}
      <label class="opt"><input type="radio" name="design-${key}" value="none"><span>None of these, see my notes</span></label>
    </fieldset>` : ""}
  </section>`;

const no = "Not yet, redraw it from my notes first";
const questionSection = ({ key, designs, questions, approved }) => {
const yes = designs.length > 1 ? "Approved, go with the design I picked" : "Approved, go with this design";
return `
  <section aria-labelledby="h-q-${key}">
    <h2 id="h-q-${key}">${questions.length ? "Questions" : "Your call"}</h2>
    ${approved ? `<p class="approved"><b>Approved.</b></p>` : questions.length ? "" : `<p class="muted">${designs.length > 1 ? "Pick a design above and approve, or say what still needs to change." : "Approve, or say what still needs to change."}</p>`}
    ${questions.map((q, qi) => `
    <fieldset class="q" data-q="${esc(q.id)}">
      <legend>${esc(q.id)}. ${esc(q.text)}</legend>
      ${str(q.why) ? `<p class="why">${esc(q.why)}</p>` : ""}
      ${arr(q.options).map((o, oi) => `<label class="opt"><input type="radio" name="q-${key}-${qi}" value="${esc(o.label)}"${o.recommended === true ? " checked" : ""}><span>${esc(o.label)}${o.recommended === true ? ' <span class="rec">Recommended</span>' : ""}${str(o.detail) ? `<small>${esc(o.detail)}</small>` : ""}</span></label>`).join("")}
      <label class="opt"><input type="radio" name="q-${key}-${qi}" value="Not sure"><span>Not sure</span></label>
      <textarea class="note" data-q-note="${esc(q.id)}" data-qi="${key}-${qi}" aria-label="Comment on ${esc(q.id)}" placeholder="Comment (optional)"></textarea>
    </fieldset>`).join("")}
    ${!approved ? `
    <fieldset class="q">
      <legend>Approve?</legend>
      <label class="opt"><input type="radio" name="approval-${key}" value="${esc(yes)}" checked><span>${esc(yes)}</span></label>
      <label class="opt"><input type="radio" name="approval-${key}" value="${esc(no)}"><span>${esc(no)}</span></label>
    </fieldset>` : ""}
  </section>`;
};
// One tab per component. Every panel is on the page; the script shows one at a time.
const componentSection = tabbed ? `
  <div class="tabs-head">
    <div class="tabs" role="tablist" aria-label="What changes">
      ${components.map((c, i) => `<button type="button" role="tab" id="tab-${c.key}" aria-controls="panel-${c.key}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(c.name)}<small>${c.approved ? "Approved" : c.designs.length > 1 ? `${c.designs.length} designs` : "1 design"}</small></button>`).join("\n      ")}
    </div>
    ${markBox}
  </div>
  ${components.map((c, i) => `<div class="panel" role="tabpanel" id="panel-${c.key}" aria-labelledby="tab-${c.key}"${i === 0 ? "" : " hidden"}>${designSection(c)}${questionSection(c)}</div>`).join("\n  ")}` : designSection(components[0]) + questionSection(components[0]);

const designData = (designs) => designs.map((d) => ({
  id: d.id,
  key: d.key,
  title: str(d.title),
  html: frameDoc(d),
  width: isObj(d.frame) && d.frame.width === "auto" ? "auto" : Number(d.frame && d.frame.width) > 0 ? Number(d.frame.width) : 1024,
  minHeight: Number(d.frame && d.frame.minHeight) > 0 ? Number(d.frame.minHeight) : 120,
  tries: d.tries,
}));

function frameDoc(d) {
  const pageClass = str(isObj(d.frame) ? d.frame.pageClass : "");
  const markup = pageClass ? `<div class="mx-page ${esc(pageClass)}">${d.markup}</div>` : d.markup;
  const script = str(d.script);
  const sharedScript = shared.script ? `<script>\n${scriptSafe(shared.script)}\n</script>` : "";
  const userScript = script
    ? `<script>try{(function(root){\n${scriptSafe(script)}\n})(document.getElementById("ux-root"))}catch(e){window.__uxerr=String(e&&e.message||e)}</script>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${[...fontLinks].map((u) => `<link rel="stylesheet" href="${esc(u)}">`).join("")}
<style id="ux-frame">#ux-root{display:flow-root;padding:16px}[data-ux-changed]{outline:2px dashed #c2185b;outline-offset:4px}:is(td,th,.td,.th,[role=gridcell],[role=columnheader])[data-ux-changed]{outline-offset:-3px}html.ux-nomark [data-ux-changed]{outline:none}[data-ux-popup][hidden]{display:none!important}[data-ux-popup] .mx-underlay{left:0}</style>
${str(d.css) ? `<style id="ux-design">${d.css.replace(/<\/style/gi, "<\\/style")}</style>` : ""}
</head><body><div id="ux-root">${markup}</div>
<script>${FRAME_HELPER.replace("__ID__", () => jsonForScript(d.key)).replace("__ICONS__", () => scriptSafe(JSON.stringify(ICONS)))}</script>${sharedScript}${userScript}
<script>if(window.__uxerr)parent.postMessage.call(parent,{ux:1,id:${jsonForScript(d.key)},type:"error",msg:window.__uxerr},"*")</script>
</body></html>`;
}

const choose = components.some((c) => !c.approved && c.designs.length > 1);
const how = `You can click around in ${designs.length > 1 ? "the designs" : "the design"}; nothing here touches your app. ${components.some(hasButtons) ? `The buttons above ${designs.length > 1 ? "each design switch between them" : "it switch between today's screen and the design"}. ` : ""}${tabbed ? `Go through each tab${choose ? " and pick a design" : ""}, then` : choose ? "Pick one, then" : "When you're done,"} press <b>Copy answers</b> at the bottom and paste into the chat.`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(`Design: ${str(page.title)}`)}</title>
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
  </header>
  <section class="summary" aria-label="Summary">
    ${summary.map(para).join("\n    ")}
    ${allApproved ? "" : `<p><b>How to answer:</b> ${how}</p>`}
  </section>
  ${settled.length ? `<section aria-labelledby="h-set"><h2 id="h-set">Settled so far</h2>${topics(settled)}</section>` : ""}
  ${assumed.length ? `<section aria-labelledby="h-as"><h2 id="h-as">Assumed: say if any of these is wrong</h2>${topics(assumed)}</section>` : ""}
  ${componentSection}
  ${allApproved ? "" : `<section aria-labelledby="h-notes">
    <h2 id="h-notes">Anything else</h2>
    <textarea class="note" id="notes" aria-label="Anything else" placeholder="Notes for me (optional)"></textarea>
    <div class="actions"><button type="button" id="copy">Copy answers</button><span id="status" role="status"></span></div>
    <textarea id="out" hidden readonly aria-label="Answers to copy"></textarea>
  </section>`}
</main>
<script type="application/json" id="ux-data">${jsonForScript({ title: str(page.title), components: components.map((c) => ({ key: c.key, name: tabbed ? c.name : "", approved: c.approved, today: c.today ? designData([c.today])[0] : null, designs: designData(c.designs), questions: c.questions.map((q) => ({ id: q.id, text: str(q.text) })) })) })}</script>
<script type="text/plain" id="ux-theme">${scriptSafe(themeCss)}</script>
<script type="application/json" id="ux-fonts">${jsonForScript([...fontLinks])}</script>
<script>
${PAGE_SCRIPT}
</script>
</body>
</html>
`;

try { fs.writeFileSync(outPath, html); } catch (e) { fail(`write ${outPath}: ${e.message}`); }
pass(`page written: ${outPath} (${Math.round(Buffer.byteLength(html) / 1024)} KB)`);

const looked = spawnSync(process.execPath, [fileURLToPath(new URL("./look.mjs", import.meta.url)), outPath, path.join(work, "pictures")], { stdio: "inherit" });
process.exit(looked.status === 0 ? 0 : 1);
