// The Gate 1 page builder (SPB-266): summary, designs styled by the app's compiled theme in frames of their own,
// questions with comment boxes, one Copy answers button, rebuilt round by round until approval.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
  assert.equal(dataOf(html).approval, true);
});

test("the builder refuses what the page can't show honestly", () => {
  const w = workspace();
  assert.match(build(VISIBLE).stdout, /failed {2}the page has a design but no --theme/);
  const noRec = { ...VISIBLE, questions: [{ id: "Q1", text: "x", options: [{ label: "a" }, { label: "b" }] }] };
  assert.match(build(noRec, w).stdout, /question Q1 must mark exactly one option "recommended": true \(it has 0\)/);
  assert.match(build({ ...VISIBLE, summary: [] }, w).stdout, /no "summary"/);
  assert.match(build({ ...VISIBLE, approval: true }, w).stdout, /"approval" is on but there are still open questions/);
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
