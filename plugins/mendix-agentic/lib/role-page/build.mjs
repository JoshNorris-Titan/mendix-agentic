// Builds a role's page for Josh. Two roles use it, each through its own skills/<role>/scripts/build-page.mjs:
//   project-manager   the plain-language summary, what "done" means (the acceptance criteria) and the open questions
//   ui-ux-designer    the designs of the part of the screen that changes (each in its own frame, styled by the app's own
//                     compiled theme) and any question about them; only once the Project Manager's page is approved
// Both carry the approval choice with the questions, so Josh can answer and approve in one reply, and one "Copy answers"
// button. The same file is rebuilt every round until he approves.
//
//   node build-page.mjs <page.json> <out.html> [--theme <compiled theme .css>] [--css <more .css>]...
//                       [--web <folder>]... [--all-fonts]
//
// page.json: see ../../skills/<role>/reference/page.md. Designs are authored HTML (the markup Mendix renders, from
// ../../skills/ui-ux-designer/reference/widget-markup.md). --theme is the CSS compile-theme.mjs writes; the Designer's page needs it.
// --css adds more CSS after it (a pluggable widget's own .css). --web names a folder the theme's url()s resolve
// against (the app's deployment/web); fonts and small images found there are inlined so the page works straight off
// disk. Fonts: normal-style faces of weight 300-700 only, unless --all-fonts.
//
// Scoping: each design is an <iframe srcdoc> document of its own. The theme CSS is in the page once and
// is handed to every frame by postMessage, so it styles the designs and never touches the page around them.
//
// Prints one line per check (passed / failed / note) and exits 1 when the page can't be built.

import fs from "node:fs";
import path from "node:path";
import { DESIGNER, PM, projectManagerStatus, roundOf } from "../role-records.mjs";
import { PAGE_CSS, PAGE_SCRIPT, FRAME_HELPER } from "./parts.mjs";

const ROLES = { [PM]: "Project Manager", [DESIGNER]: "UI/UX Designer" };

export function run(role, argv = process.argv.slice(2)) {
const roleName = ROLES[role];
const isPM = role === PM;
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
  console.error("usage: node build-page.mjs <page.json> <out.html> [--theme file.css] [--css file.css]... [--web folder]... [--all-fonts]");
  process.exit(2);
}

const fail = (msg) => { console.log(`failed  ${msg}`); process.exit(1); };
const note = (msg) => console.log(`note    ${msg}`);
const pass = (msg) => console.log(`passed  ${msg}`);

let page, pm = null;
try { page = JSON.parse(fs.readFileSync(inPath, "utf8").replace(/^\uFEFF/, "")); } catch (e) { fail(`read ${inPath}: ${e.message}`); }
if (!page || typeof page !== "object" || Array.isArray(page)) fail(`${inPath} is not a JSON object`);

// ---- the page's content ----------------------------------------------------------------------------
const arr = (x) => (Array.isArray(x) ? x : x === undefined || x === null || x === "" ? [] : [x]);
const str = (x) => (typeof x === "string" ? x.trim() : "");
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
// Ids go into attributes, selectors and the frame's script: letters, digits, _ and - only.
const ID_RE = /^[A-Za-z0-9_-]+$/;
// The Designer starts only once the Project Manager's page is approved, for that page's round (lib/role-records.mjs reads
// the same two files for the model-write gate).
if (!isPM) {
  const dir = path.dirname(path.resolve(inPath));
  if (path.basename(dir) !== DESIGNER || path.basename(path.dirname(dir)) !== "work") fail(`the Designer's record belongs in the workspace's work/${DESIGNER}/ folder, not ${dir}`);
  const st = projectManagerStatus(path.dirname(path.dirname(dir)), path.basename(inPath, ".json"));
  if (!st.ok) fail(`the Designer starts only once the Project Manager is approved: ${st.reason}`);
  pm = st.page;
  if (pm.screenChanges === false) fail("the Project Manager's record says no screen changes, so there is nothing to design; if one does, reopen that page and say so");
  const want = roundOf(pm);
  if (page.projectManagerRound !== want) fail(`"projectManagerRound" must be the approved round of the Project Manager's page this design is for (${want}), not ${JSON.stringify(page.projectManagerRound)}`);
  page = { ...page, title: str(page.title) || pm.title, kind: str(page.kind) || pm.kind, ticket: str(page.ticket) || pm.ticket, summary: page.summary ?? pm.summary };
}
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
// The Project Manager's own fields: what "done" means, and whether a screen changes.
const criteria = [];
if (isPM) {
  if (page.designs !== undefined) fail('"designs" don\'t go on the Project Manager\'s page: the UI/UX Designer draws them once this page is approved');
  if (!Array.isArray(page.criteria) || !page.criteria.length) fail('page has no "criteria" (what "done" means: a list of plain-language lines)');
  page.criteria.forEach((c, i) => {
    if (!str(c)) fail(`criterion ${i + 1} must be a line of plain text`);
    oneLine(str(c), `criterion ${i + 1}`);
    criteria.push(str(c));
  });
  if (typeof page.screenChanges !== "boolean") fail('"screenChanges" must be true or false: whether the work changes what a user sees (true sends it to the UI/UX Designer)');
  if (page.screenChanges && !(Number.isInteger(page.designLevel) && page.designLevel >= 1 && page.designLevel <= 4)) fail('"designLevel" must be 1 to 4 when a screen changes: the level Josh picked in chat');
  if (!page.screenChanges && page.designLevel !== undefined) fail('"designLevel" is set but "screenChanges" is false');
} else if (!Array.isArray(page.designs) || !page.designs.length) fail('the Designer\'s page needs at least one design in "designs"');
if (page.designs !== undefined && !Array.isArray(page.designs)) fail('"designs" must be a list');
if (page.questions !== undefined && !Array.isArray(page.questions)) fail('"questions" must be a list');
arr(page.designs).forEach((d, i) => { if (!isObj(d)) fail(`design ${i + 1} is not an object`); });
// designs drawn before suite 3.0.0 mark things data-g1-*; the frame's helper now reads data-ux-*
const renamed = (x) => (typeof x === "string" ? x.replace(/\bdata-g1-/g, "data-ux-") : x);
const designs = arr(page.designs).map((d, i) => ({ ...d, markup: renamed(d.markup), script: renamed(d.script), css: renamed(d.css), id: idOf(d.id, String.fromCharCode(65 + i), `design ${i + 1}'s`) }));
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
// "approval" is Josh's recorded answer, the field the model-write gate and the Solution Architect read:
//   { "answer": "approved", "round": N, "at": "<ISO date>" }. Absent = not approved yet.
let approvedAs = null;
if (page.approval !== undefined) {
  const ap = page.approval;
  if (isObj(ap) && ap.answer === "approved-auto-approve") fail('auto-approve is retired: record "approved" (the plan always stops for Josh)');
  if (!isObj(ap) || ap.answer !== "approved") fail(`"approval" must be { "answer": "approved", "round": N, "at": "<ISO date>" }, not ${JSON.stringify(ap)}`);
  if (!Number.isInteger(ap.round) || ap.round < 1 || ap.round > round) fail(`"approval.round" must be the round Josh approved in: a whole number from 1 to this page's round (${round})`);
  const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;
  if (typeof ap.at !== "string" || !ISO.test(ap.at) || Number.isNaN(Date.parse(ap.at))) fail('"approval.at" must be an ISO date, e.g. "2026-11-13T17:40:00Z"');
  // reopened since: that approval no longer counts, so the page asks again
  if (ap.round < round) note(`the recorded approval is for round ${ap.round} and this is round ${round}: it no longer counts, so the page asks for approval again`);
  else if (!isPM && ap.projectManagerRound !== page.projectManagerRound) fail(`"approval.projectManagerRound" must be the round of the Project Manager's summary Josh approved this design for (${page.projectManagerRound}), not ${JSON.stringify(ap.projectManagerRound)}; if the summary was reopened since, take "approval" out, raise "round" and show him again`);
  else approvedAs = "Approved";
}
if (approvedAs && !nothingOpen) fail('"approval" is recorded but there are still open questions or more than one design: move each answered question to "settled" and keep only the design Josh picked');
// Josh can approve in the same reply as his answers, so the choice is there from round 1; "offerApproval": false hides it.
const approval = !approvedAs && page.offerApproval !== false;
pass(`${isPM ? `${criteria.length} acceptance criteria` : `${designs.length} design(s)`}, ${questions.length} open question(s), round ${round}${approval ? ", approval offered" : ""}${approvedAs ? `, ${approvedAs.toLowerCase()}` : ""}`);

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
  note("the Project Manager's page has no designs, so the theme is not included");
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
    if (!/\bdata-ux-changed\b/.test(d.markup)) note(`design ${d.id}: nothing is marked data-ux-changed, so the page can't outline what changes`);
    if (/\bstyle\s*=/.test(d.markup)) note(`design ${d.id}: uses style attributes; fine where Mendix writes them (a widget's Style, the client's inline sizes), not as a shortcut`);
  }
}

// ---- assemble ---------------------------------------------------------------------------------------
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const jsonForScript = (v) => JSON.stringify(v).replace(/</g, String.fromCharCode(92) + "u003c"); // JSON.parse reads it back; no "<" survives to end the block
// Raw text going into a script element: neither a closing tag nor "<!--" may appear as written.
const scriptSafe = (t) => String(t).replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const ticket = str(page.ticket);
const eyebrow = [ticket, roleName, `round ${round}`, approvedAs ? approvedAs.toLowerCase() : nothingOpen ? "waiting for your approval" : "waiting for your answers"].filter(Boolean).join(" · ");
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

const yes = isPM ? (questions.length ? "Approved, with the answers above" : "Approved") : designs.length > 1 ? "Approved, build the design I picked" : "Approved, build this design";
const no = isPM ? "Not yet, see my comment" : "Not yet, redraw it from my notes first";
const doneSection = isPM ? `
  <section aria-labelledby="h-done">
    <h2 id="h-done">Done means</h2>
    <ol class="plain">${criteria.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
    <p class="muted">QA checks the finished work against each of these. ${page.screenChanges ? "This changes a screen, so the UI/UX Designer goes next." : "No screen changes, so there is no design step."}</p>
  </section>` : "";
const questionSection = `
  <section aria-labelledby="h-q">
    <h2 id="h-q">${questions.length ? "Questions" : "Your call"}</h2>
    ${approvedAs ? `<p class="approved"><b>${esc(approvedAs)}</b> in round ${page.approval.round}, ${esc(page.approval.at.slice(0, 10))}.</p>` : questions.length ? "" : `<p class="muted">${esc(str(page.noQuestionsNote) || (approval ? designOpen ? "Pick a design above and approve, or say what still needs to change." : "Nothing is open. Approve, or say what still needs to change." : "None open."))}</p>`}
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
      <legend>Approve?</legend>
      <label class="opt"><input type="radio" name="approval" value="${esc(yes)}" checked><span>${esc(yes)}</span></label>
      <label class="opt"><input type="radio" name="approval" value="${esc(no)}"><span>${esc(no)}</span></label>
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
    ? `<script>try{(function(root){\n${scriptSafe(script)}\n})(document.getElementById("ux-root"))}catch(e){window.__uxerr=String(e&&e.message||e)}</script>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${[...fontLinks].map((u) => `<link rel="stylesheet" href="${esc(u)}">`).join("")}
<style id="ux-frame">#ux-root{display:flow-root;padding:16px}[data-ux-changed]{outline:2px dashed #c2185b;outline-offset:4px}html.ux-nomark [data-ux-changed]{outline:none}[data-ux-popup][hidden]{display:none!important}[data-ux-popup] .mx-underlay{left:0}</style>
${str(d.css) ? `<style id="ux-design">${d.css.replace(/<\/style/gi, "<\\/style")}</style>` : ""}
</head><body><div id="ux-root">${markup}</div>
<script>${FRAME_HELPER.replace("__ID__", () => jsonForScript(d.id))}</script>${userScript}
<script>if(window.__uxerr)parent.postMessage.call(parent,{ux:1,id:${jsonForScript(d.id)},type:"error",msg:window.__uxerr},"*")</script>
</body></html>`;
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc([ticket, roleName].filter(Boolean).join(" "))}</title>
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
  ${doneSection}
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
<script type="application/json" id="ux-data">${jsonForScript({ ticket, role: roleName, round, designs: designData, questions: questions.map((q) => ({ id: q.id, text: str(q.text) })), offerApproval: approval })}</script>
<script type="text/plain" id="ux-theme">${scriptSafe(themeCss)}</script>
<script type="application/json" id="ux-fonts">${jsonForScript([...fontLinks])}</script>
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
}
