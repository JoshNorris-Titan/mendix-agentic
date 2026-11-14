// The Gate 1 page builder (SPB-266): summary, designs styled by the app's compiled theme in frames of their own,
// questions with comment boxes, one Copy answers button, rebuilt round by round until approval.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PAGE_SCRIPT, FRAME_HELPER } from "../skills/gate-1-understand/scripts/gate1-page-parts.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = path.join(PLUGIN, "skills", "gate-1-understand");
const BUILD = path.join(SKILL, "scripts", "build-gate1-page.mjs");

const THEME = `@import url("https://fonts.googleapis.com/css?family=Open+Sans");
@import url("https://cdn.example.com/other.css");
:root { --brand-primary: #264ae5; }
html { font-size: 10px; }
body { font-family: "Open Sans"; background-color: #f8f8f8; }
@font-face { font-family: "Atlas_Core$Atlas"; src: url("./fonts/Atlas.ttf?") format("truetype"); }
@font-face { font-family: "Brand"; font-style: italic; src: url("/resources/fonts/Brand-Italic.ttf"); }
.btn { color: var(--brand-primary); }
.btn-primary { background: url("resources/arrow.svg"); }
.banner { background: url("https://images.example.com/hero.jpg"); }
.mx-name-x, .form-group, .control-label, .form-control { margin: 0; }
`;

function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g1-page-"));
  const web = path.join(dir, "web");
  fs.mkdirSync(path.join(web, "fonts"), { recursive: true });
  fs.mkdirSync(path.join(web, "resources", "fonts"), { recursive: true });
  fs.writeFileSync(path.join(web, "fonts", "Atlas.ttf"), Buffer.from("fake font bytes"));
  fs.writeFileSync(path.join(web, "resources", "fonts", "Brand-Italic.ttf"), Buffer.from("italic"));
  fs.writeFileSync(path.join(web, "resources", "arrow.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
  fs.writeFileSync(path.join(dir, "theme.css"), THEME);
  return { dir, web, theme: path.join(dir, "theme.css") };
}

const VISIBLE = {
  ticket: "TT-900",
  title: "People can switch a customer off themselves",
  kind: "Feature",
  round: 1,
  summary: ["Today only an administrator can.", "After this, a button on the list does it."],
  moved: "one list instead of two pages",
  outside: ["Nothing outside the app changes."],
  designs: [
    { id: "A", title: "A filter", summary: "s", recommended: true, markup: "<div class='mx-name-x form-group' data-g1-changed><label class='control-label'>Status</label><input class='form-control'></div>", script: "root.dataset.ok = '1';", frame: { width: 1024, pageClass: "layout-atlas" } },
    { id: "B", title: "Tabs", summary: "t", markup: "<div class=\"mx-name-y made-up-class\">x</div><script>alert(1)</script>" },
  ],
  questions: [
    { id: "Q1", text: "Who may switch a customer off?", why: "w", options: [{ label: "Admins and managers", recommended: true }, { label: "Everyone" }] },
    { id: "Q2", text: "Can it be undone?", options: [{ label: "Yes", recommended: true }, { label: "No" }] },
  ],
};

function build(page, { theme, web, extra = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g1-out-"));
  const json = path.join(dir, "page.json");
  const out = path.join(dir, "page.html");
  fs.writeFileSync(json, JSON.stringify(page));
  const args = [BUILD, json, out, ...(theme ? ["--theme", theme] : []), ...(web ? ["--web", web] : []), ...extra];
  const r = spawnSync(process.execPath, args, { encoding: "utf8" });
  return { status: r.status, stdout: r.stdout + r.stderr, html: fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "" };
}

const dataOf = (html) => JSON.parse(html.match(/<script type="application\/json" id="g1-data">([\s\S]*?)<\/script>/)[1]);
const themeOf = (html) => html.match(/<script type="text\/plain" id="g1-theme">([\s\S]*?)<\/script>/)[1];
const bodyOf = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style>[\s\S]*?<\/style>/, "");
const styleOf = (html) => html.match(/<style>([\s\S]*?)<\/style>/)[1];

test("a visible change: summary, designs with picks and notes, questions with comment boxes, one copy button", () => {
  const w = workspace();
  const { status, stdout, html } = build(VISIBLE, w);
  assert.equal(status, 0, stdout);
  assert.match(stdout, /passed {2}2 design\(s\), 2 open question\(s\), round 1/);
  assert.match(stdout, /passed {2}page written: /);
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /TT-900 · Gate 1 · round 1 · waiting for your answers/);
  assert.match(html, /<span class="kind">Feature<\/span>/);
  assert.match(html, /Where my reading has moved:<\/b> one list instead of two pages/);
  assert.match(html, /What changes outside the app/);
  // designs: one radio each, the recommended one checked and labelled, a notes box each, and "None of these"
  assert.match(html, /<input type="radio" name="design" value="A" checked><span>Pick design A<\/span>/);
  assert.match(html, /<input type="radio" name="design" value="B"><span>Pick design B<\/span>/);
  assert.match(html, /A filter <span class="rec">Recommended<\/span>/);
  assert.equal((bodyOf(html).match(/data-design-note="/g) || []).length, 2);
  assert.match(html, /value="none"><span>None of these, see my notes/);
  // questions: recommended preselected and labelled, "Not sure, ticket it", a comment box each
  assert.match(html, /name="q-0" value="Admins and managers" checked><span>Admins and managers <span class="rec">Recommended<\/span>/);
  assert.equal((html.match(/value="Not sure, ticket it"/g) || []).length, 2);
  assert.equal((bodyOf(html).match(/data-q-note="/g) || []).length, 2);
  // nothing settled yet, so no approval choice; one Copy answers button and the fallback box
  assert.doesNotMatch(bodyOf(html), /name="approval"/);
  assert.equal((html.match(/>Copy answers</g) || []).length, 1);
  assert.match(html, /<textarea id="out" hidden readonly/);
  assert.match(html, /id="notes"/);
});

test("designs are scoped: each is its own frame document, the theme is in the page once and never in its styles", () => {
  const w = workspace();
  const { html, stdout } = build(VISIBLE, w);
  const data = dataOf(html);
  assert.equal(data.designs.length, 2);
  const [a, b] = data.designs;
  assert.match(a.html, /^<!doctype html>/);
  assert.match(a.html, /<div id="g1-root"><div class="mx-page layout-atlas"><div class='mx-name-x form-group' data-g1-changed>/);
  assert.match(a.html, /root\.dataset\.ok = '1';/);
  assert.equal(a.width, 1024);
  assert.doesNotMatch(b.html, /alert\(1\)/, "a script tag in the markup is removed");
  assert.match(stdout, /design B: a script tag in the markup was removed/);
  // the design markup is not in the page's own DOM, only in the frame documents
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ""), /mx-name-x/);
  // the theme sits once, as inert text handed to the frames; the page's own style has none of it
  const theme = themeOf(html);
  assert.match(theme, /--brand-primary: #264ae5/);
  assert.equal(html.split("--brand-primary: #264ae5").length - 1, 1);
  assert.doesNotMatch(styleOf(html), /brand-primary|\.btn\b|Atlas_Core/);
  // the frames get the theme by message, and the class note names what the theme doesn't style
  assert.match(html, /type: "theme", css: theme/);
  assert.match(stdout, /design B: 1 class\(es\) the theme doesn't style[^\n]*made-up-class/);
  assert.match(stdout, /design B: nothing is marked data-g1-changed/);
});

test("the theme's files are inlined from --web; remote loads other than Google Fonts are removed", () => {
  const w = workspace();
  const { html, stdout } = build(VISIBLE, w);
  const theme = themeOf(html);
  assert.match(theme, /font-family: "Atlas_Core\$Atlas"; *;src:url\("data:font\/ttf;base64,/);
  assert.doesNotMatch(theme, /Brand-Italic|font-style: italic/, "italic faces are left out by default");
  assert.match(theme, /\.btn-primary \{ background: url\("data:image\/svg\+xml;base64,/);
  assert.doesNotMatch(theme, /cdn\.example\.com|images\.example\.com/);
  assert.match(stdout, /2 reference\(s\) to another site removed/);
  assert.match(stdout, /1 italic or very light\/heavy font face\(s\) left out/);
  // Google Fonts stays, as a link inside each frame
  assert.match(dataOf(html).designs[0].html, /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css\?family=Open\+Sans">/);
  const all = build(VISIBLE, { ...w, extra: ["--all-fonts"] });
  assert.match(themeOf(all.html), /font-family: "Brand"; font-style: italic; *;src:url\("data:font\/ttf;base64,/);
});

test("nothing loads from anywhere but Google Fonts", () => {
  const w = workspace();
  for (const { html } of [build(VISIBLE, w), build({ ...VISIBLE, designs: undefined })]) {
    const text = html + dataOf(html).designs.map((d) => d.html).join("\n");
    const loads = [
      ...text.matchAll(/\b(?:src|href)\s*=\s*["'](https?:)?\/\/([^/"']+)/g),
      ...text.matchAll(/url\(\s*["']?(https?:)?\/\/([^/"')]+)/g),
      ...text.matchAll(/@import\s+(?:url\()?\s*["']?(https?:)?\/\/([^/"')]+)/g),
    ].map((m) => m[2]);
    for (const host of loads) assert.match(host, /^fonts\.(googleapis|gstatic)\.com$/, `loads from ${host}`);
  }
});

test("light and dark themes, a phone gutter, and no horizontal page scroll", () => {
  const { html } = build({ ...VISIBLE, designs: undefined });
  const css = styleOf(html);
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\)/);
  assert.match(css, /:root\[data-theme="dark"\] \{/);
  assert.match(css, /body \{[^}]*background: var\(--bg\)/);
  assert.match(css, /padding-left: max\(16px, env\(safe-area-inset-left/);
  assert.match(css, /overflow-x: hidden/);
  assert.match(css, /\.frame-wrap \{ overflow-x: auto/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1/);
});

test("a background-only change: no design section, no theme, the questions or approval only", () => {
  const page = { ...VISIBLE, designs: undefined, kind: "Feature · works in the background" };
  const { status, html } = build(page);
  assert.equal(status, 0);
  assert.doesNotMatch(bodyOf(html), /id="h-design"|name="design"|Outline what changes/);
  assert.equal(dataOf(html).designs.length, 0);
  assert.equal(themeOf(html), "");
  assert.equal((bodyOf(html).match(/data-q-note="/g) || []).length, 2);
});

test("nothing open: the approval choice appears, Approved preselected, with auto-approve and Not yet", () => {
  const { html, stdout } = build({ ...VISIBLE, round: 3, designs: [VISIBLE.designs[0]], questions: [], settled: [{ topic: "Who", answer: "Admins" }] }, workspace());
  assert.match(stdout, /round 3, approval offered/);
  assert.match(html, /waiting for your approval/);
  assert.match(html, /name="approval" value="Approved" checked>/);
  assert.match(html, /name="approval" value="Approved, auto-approve">/);
  assert.match(html, /name="approval" value="Not yet, see my comment">/);
  assert.match(html, /id="approval-note"/);
  assert.match(html, /Settled so far[\s\S]*<b>Who<\/b><span>Admins<\/span>/);
  // a single remaining design keeps its notes box but has nothing to pick
  assert.doesNotMatch(bodyOf(html), /name="design"/);
  assert.match(html, /data-design-note="A"/);
  assert.equal(dataOf(html).offerApproval, true);
});

test("the builder refuses what the page can't show honestly", () => {
  const w = workspace();
  assert.match(build(VISIBLE).stdout, /failed {2}the page has a design but no --theme/);
  const noRec = { ...VISIBLE, questions: [{ id: "Q1", text: "x", options: [{ label: "a" }, { label: "b" }] }] };
  assert.match(build(noRec, w).stdout, /question Q1 must mark exactly one option "recommended": true \(it has 0\)/);
  assert.match(build({ ...VISIBLE, summary: [] }, w).stdout, /no "summary"/);
  assert.match(build({ ...VISIBLE, offerApproval: true }, w).stdout, /"offerApproval" is on but there are still open questions/);
  const twoRec = { ...VISIBLE, designs: VISIBLE.designs.map((d) => ({ ...d, recommended: true })) };
  assert.match(build(twoRec, w).stdout, /more than one design is marked recommended/);
  for (const bad of [noRec, { ...VISIBLE, summary: [] }]) assert.equal(build(bad, w).status, 1);
});

test("the page's scripts parse, and the copy text covers picks, comments, approval and notes", () => {
  new Function(PAGE_SCRIPT);
  new Function(FRAME_HELPER.replace("__ID__", '"A"'));
  for (const s of ['"Design: "', '"Notes on design "', '"  Answer: "', '"  Comment: "', '"Approval: "', '"Notes: "', "Gate 1 round "]) {
    assert.ok(PAGE_SCRIPT.includes(s), s);
  }
  // clipboard blocked: the text is shown selected instead
  assert.match(PAGE_SCRIPT, /out\.hidden = false;[\s\S]*out\.select\(\)/);
  // the frame helper makes Mendix's own clicks work
  for (const s of [".mx-tabcontainer-tabs", ".mx-groupbox-collapsible", ".widget-combobox-item", "data-g1-open", "data-g1-close", "data-g1-toggle", "data-g1-popup"]) {
    assert.ok(FRAME_HELPER.includes(s), s);
  }
});

test("the markup reference covers the widgets a design is built from", () => {
  const ref = fs.readFileSync(path.join(SKILL, "reference", "widget-markup.md"), "utf8");
  for (const s of ["mx-name-{Name}", "mx-layoutgrid", "btn mx-button", "form-group", "mx-textbox", "mx-textarea", "mx-checkbox",
    "mx-radiogroup", "mx-compound-control", "widget-combobox", "mx-dataview", "mx-listview", "mx-groupbox", "mx-tabcontainer",
    "mx-navigationlist", "widget-datagrid", "filter-container", "widget-gallery", "mx-window", "mx-underlay", "widget-badge", "mx-icon-lined"]) {
    assert.ok(ref.includes(s), s);
  }
  assert.doesNotMatch(ref, /mirror/i);
});

// ---- review round (SPB-266): ids, input checks, fonts, the recorded approval ------------------------------------

test("question and design ids must be unique and plain; an unnamed one never silently collides", () => {
  const w = workspace();
  const clash = { ...VISIBLE, questions: [{ ...VISIBLE.questions[0], id: "Q2" }, { ...VISIBLE.questions[1], id: undefined }] };
  const r = build(clash, w);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /failed {2}two questions have the id "Q2"/);
  assert.match(build({ ...VISIBLE, questions: [{ ...VISIBLE.questions[0], id: "a b" }] }, w).stdout, /question id "a b" may hold only letters/);
  const evil = "A</script><img src=x onerror=alert(4)>";
  const bad = build({ ...VISIBLE, designs: [{ ...VISIBLE.designs[0], id: evil }, VISIBLE.designs[1]] }, w);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /design id "A<\/script><img src=x onerror=alert\(4\)>" may hold only letters/);
  assert.match(build({ ...VISIBLE, designs: [VISIBLE.designs[0], { ...VISIBLE.designs[1], id: "A" }] }, w).stdout, /two designs have the id "A"/);
});

test("a malformed page or an unwritable output is a failed line, not a stack trace", () => {
  const w = workspace();
  for (const [page, want] of [
    [{ ...VISIBLE, designs: [null] }, /failed {2}design 1 is not an object/],
    [{ ...VISIBLE, questions: [VISIBLE.questions[0], null] }, /failed {2}question 2 is not an object/],
  ]) {
    const r = build(page, w);
    assert.equal(r.status, 1);
    assert.match(r.stdout, want);
    assert.doesNotMatch(r.stdout, /\n\s+at /);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g1-bad-"));
  const json = path.join(dir, "p.json");
  fs.writeFileSync(json, JSON.stringify({ ...VISIBLE, designs: undefined }));
  fs.writeFileSync(path.join(dir, "file"), "x");
  const r = spawnSync(process.execPath, [BUILD, json, path.join(dir, "file", "out.html")], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /failed {2}write /);
  assert.doesNotMatch(r.stdout + r.stderr, /\n\s+at /);
  fs.writeFileSync(json, "null");
  assert.match(spawnSync(process.execPath, [BUILD, json, path.join(dir, "o.html")], { encoding: "utf8" }).stdout, /is not a JSON object/);
});

test("fonts: a variable font's range reaching 300-700 is kept; a missing file leaves the face as it was; a local @import is named as local", () => {
  const w = workspace();
  fs.writeFileSync(path.join(w.web, "fonts", "Var.woff2"), Buffer.from("variable"));
  fs.appendFileSync(w.theme, `@font-face { font-family: "Var"; font-weight: 100 900; src: url("./fonts/Var.woff2") format("woff2"); }
@font-face { font-family: "Thin"; font-weight: 100 200; src: url("./fonts/Var.woff2"); }
@font-face { font-family: "Gone"; src: url("./fonts/Gone.ttf") format("truetype"); }
@import "local-extra.css";
`);
  const { html, stdout } = build(VISIBLE, w);
  const theme = themeOf(html);
  assert.match(theme, /font-family: "Var"; font-weight: 100 900; *;src:url\("data:font\/woff2;base64,/);
  assert.doesNotMatch(theme, /"Thin"/);
  assert.match(theme, /@font-face \{ font-family: "Gone"; src: url\("\.\/fonts\/Gone\.ttf"\) format\("truetype"\); \}/);
  assert.match(stdout, /theme file\(s\) not found under --web, left as they were: \.\/fonts\/Gone\.ttf/);
  assert.match(stdout, /1 local @import\(s\) removed/);
  assert.match(stdout, /2 reference\(s\) to another site removed/);
});

test("several designs with none recommended: nothing preselected, and a warning", () => {
  const w = workspace();
  const { stdout, html } = build({ ...VISIBLE, designs: VISIBLE.designs.map((d) => ({ ...d, recommended: false })) }, w);
  assert.match(stdout, /note {4}several designs and none marked recommended/);
  assert.doesNotMatch(bodyOf(html), /name="design" value="[^"]*" checked/);
});

test("two designs and no questions: the design pick is still open, so no approval choice", () => {
  const { html, stdout } = build({ ...VISIBLE, questions: [] }, workspace());
  assert.doesNotMatch(stdout, /approval offered/);
  assert.doesNotMatch(bodyOf(html), /name="approval"/);
  assert.match(bodyOf(html), /name="design" value="A" checked/);
  assert.equal(dataOf(html).offerApproval, false);
});

test("Josh's approval is recorded in the JSON's approval field, which Gate 2 reads", () => {
  const w = workspace();
  const settledPage = { ...VISIBLE, round: 4, designs: [VISIBLE.designs[0]], questions: [] };
  for (const [answer, label] of [["approved", "Approved"], ["approved-auto-approve", "Approved, auto-approve"]]) {
    const { status, html, stdout } = build({ ...settledPage, approval: { answer, round: 4, at: "2026-11-13T17:40:00Z" } }, w);
    assert.equal(status, 0, stdout);
    assert.match(stdout, new RegExp(`round 4, ${label.toLowerCase()}`));
    assert.match(bodyOf(html), new RegExp(`<p class="approved"><b>${label}</b> in round 4, 2026-11-13\\.</p>`));
    assert.doesNotMatch(bodyOf(html), /name="approval"/);
    assert.equal(dataOf(html).offerApproval, false);
  }
  const ok = { answer: "approved", round: 4, at: "2026-11-13T17:40:00Z" };
  for (const bad of ["approved", { ...ok, answer: "approved-auto" }, { ...ok, answer: "yes" }, null]) {
    assert.match(build({ ...settledPage, approval: bad }, w).stdout, /failed {2}"approval" must be \{ "answer": "approved" \| "approved-auto-approve", "round": N, "at": "<ISO date>" \}/);
  }
  assert.match(build({ ...settledPage, approval: { ...ok, round: 0 } }, w).stdout, /failed {2}"approval\.round" must be/);
  assert.match(build({ ...settledPage, approval: { ...ok, at: "last week" } }, w).stdout, /failed {2}"approval\.at" must be an ISO date/);
  assert.match(build({ ...VISIBLE, approval: { ...ok, round: 1 } }, w).stdout, /failed {2}"approval" is recorded but there are still open questions/);
  const doc = fs.readFileSync(path.join(SKILL, "SKILL.md"), "utf8");
  assert.match(doc, /"approval": \{ "answer": "approved", "round": 3, "at": "2026-11-13T17:40:00Z" \}/);
  assert.match(doc, /`"approved"` \(Approved\) or `"approved-auto-approve"` \(Approved, auto-approve\)/);
  assert.match(doc, /whether by the page's copied answers or\s+typed in chat/);
  assert.match(fs.readFileSync(path.join(SKILL, "reference", "page.md"), "utf8"), /"approval": \{ "answer": "approved", "round": 3, "at": "2026-11-13T17:40:00Z" \}\s+\/\/ Josh's recorded answer/);
});

// ---- the page and frame scripts in a real browser ------------------------------------------------------------
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch {}
const needBrowser = chromium ? false : "Playwright isn't installed where Node can find it";

const BEHAVIOUR = {
  ticket: "TT-901", title: "Behaviour", kind: "Feature", round: 2, summary: ["s"],
  designs: [
    { id: "A", title: "Widgets", recommended: true, frame: { width: "auto" }, markup: `
<div class="mx-tabcontainer mx-name-tabs" data-g1-changed><ul class="nav nav-tabs mx-tabcontainer-tabs" role="tablist">
<li class="active" role="presentation"><a href="#" id="t0" aria-controls="p0" role="tab" aria-selected="true" tabindex="0">One</a></li>
<li class="" role="presentation"><a href="#" id="t1" aria-controls="p1" role="tab" aria-selected="false" tabindex="-1">Two</a></li></ul>
<div class="tab-content mx-tabcontainer-content"><div class="tab-pane mx-tabcontainer-pane active" id="p0" role="tabpanel">one</div><div class="tab-pane mx-tabcontainer-pane" id="p1" role="tabpanel">two</div></div></div>
<div class="mx-groupbox mx-groupbox-collapsible mx-name-gb"><h4 class="mx-groupbox-header" role="button" tabindex="0" aria-expanded="true"><i class="mx-icon-filled mx-groupbox-collapse-icon mx-icon-substract"></i>Group</h4><div class="mx-groupbox-body" role="region">body</div></div>
<div class="widget-combobox"><div class="widget-combobox-input-container form-control" id="cb"><span class="widget-combobox-caption-text">All</span></div>
<div class="widget-combobox-menu widget-combobox-menu-hidden"><ul class="widget-combobox-menu-list"><li class="widget-combobox-item" role="option">All</li><li class="widget-combobox-item" role="option">Open</li></ul></div></div>
<p id="elsewhere">elsewhere</p>
<button type="button" class="btn mx-button" id="opener" data-g1-open="#pop">Open</button>
<div data-g1-popup id="pop" hidden><div class="modal-dialog mx-window mx-window-active" role="dialog" style="z-index: 102; width: 300px;"><div class="modal-content mx-window-content"><div class="modal-header mx-window-header"><button type="button" class="close" aria-label="close">x</button><h4>Pop</h4></div><div class="modal-body mx-window-body"><button type="button" id="closer" data-g1-close>Done</button></div></div></div><div class="mx-underlay"></div></div>` },
    { id: "B", title: "Plain", markup: `<p data-g1-changed>b</p>` },
  ],
  questions: [
    { id: "Q1", text: "First", options: [{ label: "Yes", recommended: true }, { label: "No" }] },
    { text: "Second", options: [{ label: "Left", recommended: true }, { label: "Right" }] },
  ],
};

async function open(page, { grant = false, width = 1280, theme } = {}) {
  const w = workspace();
  if (theme) fs.appendFileSync(w.theme, theme);
  const { html, stdout, status } = build(page, w);
  assert.equal(status, 0, stdout);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "g1-b-")), "page.html");
  fs.writeFileSync(file, html);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, permissions: grant ? ["clipboard-read", "clipboard-write"] : [] });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("dialog", (d) => { errors.push("dialog: " + d.message()); d.dismiss(); });
  try {
    await p.goto(pathToFileURL(file).href);
    if (page.designs && page.designs.length) {
      // the frames are sandboxed (this page can't look inside), so each one says when its theme is in
      await p.waitForFunction((n) => document.querySelectorAll("iframe[data-themed]").length === n, page.designs.length, { timeout: 10000 });
    }
  } catch (e) {
    await browser.close(); // a page that never gets ready must not leave the browser (and the test run) hanging
    throw e;
  }
  return { browser, p, errors };
}

async function fillAndCopy(p) {
  await p.check('input[name="design"][value="B"]');
  await p.fill('[data-design-note="A"]', "note on A");
  await p.fill('[data-design-note="B"]', "note on B");
  await p.check('input[name="q-1"][value="Right"]');
  const notes = await p.$$("[data-q-note]");
  await notes[0].fill("comment 0");
  await notes[1].fill("comment 1");
  await p.fill("#notes", "general");
  await p.click("#copy");
  await p.waitForFunction(() => document.getElementById("status").textContent.length > 0);
}

const COPIED = [
  "TT-901 Gate 1 round 2 answers",
  "Design: B. Plain",
  "Notes on design A (Widgets): note on A",
  "Notes on design B (Plain): note on B",
  "Q1. First",
  "  Answer: Yes",
  "  Comment: comment 0",
  "Q2. Second",
  "  Answer: Right",
  "  Comment: comment 1",
  "Notes: general",
].join("\n");

test("copy answers, clipboard allowed: every pick and comment, each under its own question", { skip: needBrowser, timeout: 60000 }, async () => {
  const { browser, p, errors } = await open(BEHAVIOUR, { grant: true });
  try {
    await fillAndCopy(p);
    assert.equal(await p.textContent("#status"), "Copied. Paste it into the chat.");
    assert.equal((await p.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n"), COPIED);
    assert.equal(await p.$eval("#out", (o) => o.hidden), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("copy answers, clipboard blocked: the same text, shown and selected for Ctrl+C", { skip: needBrowser, timeout: 60000 }, async () => {
  const { browser, p, errors } = await open(BEHAVIOUR);
  try {
    await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("blocked")); });
    await fillAndCopy(p);
    assert.match(await p.textContent("#status"), /Copy was blocked/);
    assert.equal((await p.$eval("#out", (o) => o.value)).replace(/\r\n/g, "\n"), COPIED);
    assert.deepEqual(await p.evaluate(() => { const o = document.getElementById("out"); return [o.hidden, document.activeElement === o, o.selectionStart, o.selectionEnd === o.value.length]; }), [false, true, 0, true]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("approval round: the copied text carries the approval and its comment", { skip: needBrowser, timeout: 60000 }, async () => {
  const { browser, p } = await open({ ...BEHAVIOUR, designs: [BEHAVIOUR.designs[1]], questions: [] }, { grant: true });
  try {
    await p.check('input[name="approval"][value="Approved, auto-approve"]');
    await p.fill("#approval-note", "ship it");
    await p.click("#copy");
    await p.waitForFunction(() => document.getElementById("status").textContent.length > 0);
    const text = (await p.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
    assert.equal(text, "TT-901 Gate 1 round 2 answers\nApproval: Approved, auto-approve\n  Comment: ship it");
  } finally { await browser.close(); }
});

test("in the frame: the theme arrives, tabs switch, group boxes collapse, popups open and close, combo boxes pick and close", { skip: needBrowser, timeout: 60000 }, async () => {
  const { browser, p, errors } = await open(BEHAVIOUR);
  try {
    const f = p.frameLocator('iframe[title^="Design A"]');
    assert.equal(await f.locator("#g1-theme").count(), 1);
    assert.match(await f.locator("#g1-theme").evaluate((s) => s.textContent), /--brand-primary/);
    await f.locator("#t1").click();
    assert.deepEqual(await f.locator("body").evaluate(() => [document.getElementById("p1").classList.contains("active"), document.getElementById("p0").classList.contains("active"),
      document.getElementById("t1").getAttribute("aria-selected"), document.getElementById("t1").parentElement.className]), [true, false, "true", "active"]);
    await f.locator(".mx-groupbox-header").click();
    assert.deepEqual(await f.locator(".mx-groupbox").evaluate((g) => [g.classList.contains("collapsed"), g.querySelector(".mx-groupbox-body").style.display, g.querySelector("i").classList.contains("mx-icon-add")]), [true, "none", true]);
    await f.locator(".mx-groupbox-header").click();
    assert.equal(await f.locator(".mx-groupbox").evaluate((g) => g.classList.contains("collapsed")), false);
    await f.locator("#opener").click();
    assert.equal(await f.locator("#pop").evaluate((x) => x.hidden), false);
    assert.ok(Number.parseFloat(await f.locator(".mx-window").evaluate((w) => w.style.top)) >= 20, "the popup is placed");
    await f.locator("#closer").click();
    assert.equal(await f.locator("#pop").evaluate((x) => x.hidden), true);
    await f.locator("#opener").click();
    await f.locator(".mx-window-header .close").click();
    assert.equal(await f.locator("#pop").evaluate((x) => x.hidden), true);
    const menuHidden = () => f.locator(".widget-combobox-menu").evaluate((m) => m.classList.contains("widget-combobox-menu-hidden"));
    await f.locator("#cb").click();
    assert.equal(await menuHidden(), false);
    await f.locator(".widget-combobox-item", { hasText: "Open" }).click();
    assert.equal(await f.locator(".widget-combobox-caption-text").textContent(), "Open");
    assert.equal(await menuHidden(), true);
    await f.locator("#cb").click();
    await f.locator("#elsewhere").click();
    assert.equal(await menuHidden(), true, "a click elsewhere closes the menu");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("hostile text stays text: title, labels, summary, question and theme can't run script or break the page", { skip: needBrowser, timeout: 60000 }, async () => {
  const X = (n) => `</script><script>window.__pwned${n}=1</script><img src=x onerror="window.__pwned${n}=2">"'`;
  const page = {
    ...BEHAVIOUR,
    ticket: "TT-902",
    title: "Title " + X(1),
    kind: "Feature " + X(2),
    summary: ["Summary " + X(3)],
    moved: "Moved " + X(4),
    settled: [{ topic: "T " + X(5), answer: "A " + X(6) }],
    designs: [{ ...BEHAVIOUR.designs[0], title: "D " + X(7), summary: X(8), good: [X(9)] }, BEHAVIOUR.designs[1]],
    questions: [{ id: "Q1", text: "Q " + X(10), why: X(11), options: [{ label: "L " + X(12), recommended: true, detail: X(13) }] }],
  };
  const theme = `.hostile::after { content: "</script><script>window.__pwned14=1</script>"; }\n`;
  const { browser, p, errors } = await open(page, { theme });
  try {
    await p.waitForTimeout(300);
    const pwned = await p.evaluate(() => Object.keys(window).filter((k) => k.startsWith("__pwned")));
    assert.deepEqual(pwned, []);
    assert.equal(await p.textContent("h1"), "Title " + X(1));
    assert.equal(await p.locator("legend").first().textContent(), "Q1. Q " + X(10));
    assert.equal(await p.locator('input[name="q-0"]').first().getAttribute("value"), "L " + X(12));
    const f = p.frameLocator('iframe[title^="Design A"]');
    assert.match(await f.locator("#g1-theme").evaluate((s) => s.textContent), /window\.__pwned14=1/, "the theme reaches the frame whole");
    assert.equal(await f.locator("body").evaluate(() => Object.keys(window).filter((k) => k.startsWith("__pwned")).length), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ---- last review round (SPB-266) ---------------------------------------------------------------------------------

test("the approval answer must be one of the two own values: no prototype names, no lists, a failed line not a stack trace", () => {
  const w = workspace();
  const settledPage = { ...VISIBLE, round: 4, designs: [VISIBLE.designs[0]], questions: [] };
  for (const answer of ["toString", "constructor", "__proto__", ["approved"], 1]) {
    const r = build({ ...settledPage, approval: { answer, round: 4, at: "2026-11-13" } }, w);
    assert.equal(r.status, 1, JSON.stringify(answer));
    assert.match(r.stdout, /failed {2}"approval" must be \{ "answer"/);
    assert.doesNotMatch(r.stdout, /\n\s+at /);
  }
});

test("the approval's date must be ISO, and its round no later than the page's", () => {
  const w = workspace();
  const settledPage = { ...VISIBLE, round: 4, designs: [VISIBLE.designs[0]], questions: [] };
  for (const at of ["1", "13/11/2026", "2026-11-13 17:40", "tomorrow"]) {
    assert.match(build({ ...settledPage, approval: { answer: "approved", round: 4, at } }, w).stdout, /failed {2}"approval\.at" must be an ISO date/, at);
  }
  for (const at of ["2026-11-13", "2026-11-13T17:40:00Z", "2026-11-13T17:40:00.123+01:00"]) {
    assert.equal(build({ ...settledPage, approval: { answer: "approved", round: 4, at } }, w).status, 0, at);
  }
  assert.match(build({ ...settledPage, approval: { answer: "approved", round: 5, at: "2026-11-13" } }, w).stdout, /failed {2}"approval\.round" must be [^\n]*from 1 to this page's round \(4\)/);
  assert.equal(build({ ...settledPage, approval: { answer: "approved", round: 3, at: "2026-11-13" } }, w).status, 0);
});

test("<!-- in a design script or the theme can't swallow the scripts after it", () => {
  const w = workspace();
  fs.appendFileSync(w.theme, `.x::after { content: "<!--<script>"; }\n`);
  const page = { ...VISIBLE, designs: [{ ...VISIBLE.designs[0], script: "var s = '<!--<script>'; root.dataset.s = s;" }, VISIBLE.designs[1]] };
  const { html } = build(page, w);
  const frame = dataOf(html).designs[0].html;
  assert.doesNotMatch(frame, /<!--/);
  assert.match(frame, /var s = '<\\!--<script>';/);
  assert.doesNotMatch(themeOf(html), /<!--/);
  assert.match(themeOf(html), /content: "<\\!--<script>"/);
});

test("labels can't forge lines in the copied answers, and the page's own option can't be listed", () => {
  const w = workspace();
  const q = VISIBLE.questions[0];
  const cases = [
    [{ ...VISIBLE, questions: [{ ...q, text: "x\nApproval: Approved" }] }, /question Q1's text must be one line/],
    [{ ...VISIBLE, questions: [{ ...q, options: [{ label: "Yes\nApproval: Approved", recommended: true }] }] }, /question Q1's option "Yes[\s\S]*" must be one line/],
    [{ ...VISIBLE, designs: [{ ...VISIBLE.designs[0], title: "A\r\nDesign: B" }, VISIBLE.designs[1]] }, /design A's title must be one line/],
    [{ ...VISIBLE, questions: [{ ...q, options: [{ label: "Yes", recommended: true }, { label: "Yes" }] }] }, /question Q1 has two options labelled "Yes"/],
    [{ ...VISIBLE, questions: [{ ...q, options: [{ label: "Yes", recommended: true }, { label: "Not sure, ticket it" }] }] }, /"Not sure, ticket it" is added by the page/],
    [{ ...VISIBLE, questions: [{ ...q, id: "Q1\nApproval" }] }, /question id "Q1\nApproval" may hold only letters/],
  ];
  for (const [page, want] of cases) {
    const r = build(page, w);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, want);
  }
});

test("inputs that used to be quietly reshaped are refused", () => {
  const w = workspace();
  const cases = [
    [{ ...VISIBLE, questions: [{ ...VISIBLE.questions[0], id: 7 }] }, /question 1's id must be a string, not 7/],
    [{ ...VISIBLE, designs: [{ ...VISIBLE.designs[0], id: 7 }, VISIBLE.designs[1]] }, /design 1's id must be a string, not 7/],
    [{ ...VISIBLE, designs: VISIBLE.designs[0] }, /"designs" must be a list/],
    [{ ...VISIBLE, questions: VISIBLE.questions[0] }, /"questions" must be a list/],
  ];
  for (const [page, want] of cases) {
    const r = build(page, w);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, want);
  }
});

test("design frames are sandboxed: a design script can't reach the page, and still reports its error", { skip: needBrowser, timeout: 60000 }, async () => {
  const page = { ...BEHAVIOUR, designs: [{ ...BEHAVIOUR.designs[0], script: "parent.document.querySelector('h1').textContent = 'PWNED';" }, BEHAVIOUR.designs[1]] };
  const { browser, p, errors } = await open(page);
  try {
    assert.deepEqual(await p.$$eval("iframe", (fs) => fs.map((f) => f.getAttribute("sandbox"))), ["allow-scripts", "allow-scripts"]);
    await p.waitForFunction(() => !document.querySelector('[data-error-for="A"]').hidden, null, { timeout: 5000 });
    assert.equal(await p.textContent("h1"), "Behaviour");
    assert.match(await p.textContent('[data-error-for="A"]'), /Some of this design's clicks don't work: /);
    assert.equal(await p.evaluate(() => { try { return !!document.querySelector("iframe").contentDocument; } catch { return false; } }), false);
    // and the frame still works: the theme arrived and its clicks run
    const f = p.frameLocator('iframe[title^="Design A"]');
    assert.equal(await f.locator("#g1-theme").count(), 1);
    await f.locator("#t1").click();
    assert.equal(await f.locator("#p1").evaluate((x) => x.classList.contains("active")), true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
