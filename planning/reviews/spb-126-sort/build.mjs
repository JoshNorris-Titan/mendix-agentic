// Builds ../spb-126-sort.html from agent-rows.json (five read-only sort agents), extra-rows.json (files only
// WebCoQuote has that the merges need) and suite-newer.tsv (rows where the suite's file is simply newer).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, f), "utf8");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const NAME = { tt: "Titan Time", wq: "WebCoQuote", am: "Ameristar", bf: "Brookfield" };
const CALL = { suite: "Into the suite", project: "Project's own", drop: "Drop, take the suite's" };

const rows = [...JSON.parse(read("agent-rows.json")), ...JSON.parse(read("extra-rows.json")).map((r) => ({ ...r, batch: "N" }))];
const newer = read("suite-newer.tsv").trim().split("\n").map((l) => { const [project, file, why] = l.split("\t"); return { project, file, why }; });

const AREA = [
  ["A", "Setup, manual, scripts and tests"],
  ["B", "The preview shell and screen parts"],
  ["C", "Sample data, expressions and the model reader"],
  ["D", "Flows, page layouts and page drawing"],
  ["E", "Reading and writing pages (the translator)"],
  ["N", "New files only WebCoQuote has, which the merges need"],
];
let n = 0;
const counts = { suite: 0, project: 0, drop: 0 };
const look = rows.filter((r) => !r.plain).length;
function tr(r) {
  const id = "r" + ++n; r.id = id; counts[r.call]++;
  const opts = Object.entries(CALL).map(([k, v]) => `<option value="${k}"${k === r.call ? " selected" : ""}>${v}</option>`).join("");
  const why = [r.reason, r.where && `Where: ${r.where}`].filter(Boolean).map(esc).join("<br>");
  const risk = r.risk ? `<div class="risk">Watch: ${esc(r.risk)}</div>` : "";
  return `<tr class="${r.plain ? "" : "look"}"><td class="id">${id}</td><td><span class="p">${NAME[r.project]}</span> <code>${esc(r.file)}</code><div>${esc(r.what)}</div></td>`
    + `<td><select data-id="${id}" data-file="${esc(r.project + " " + r.file)}" data-orig="${r.call}" aria-label="Call for ${id}">${opts}</select></td>`
    + `<td class="where">${why}${risk}</td></tr>`;
}
const head = `<thead><tr><th>#</th><th>What the project changed</th><th>Call</th><th>Why / where</th></tr></thead>`;
const groups = AREA.map(([k, title]) => {
  const g = rows.filter((r) => r.batch === k);
  const lk = g.filter((r) => !r.plain), pl = g.filter((r) => r.plain);
  return `<div class="grp"><h3>${esc(title)}</h3>
${lk.length ? `<table class="tbl">${head}<tbody>${lk.map(tr).join("")}</tbody></table>` : ""}
${pl.length ? `<details><summary>${pl.length} plain row${pl.length > 1 ? "s" : ""} (renames, wording, the suite already has it)</summary><table class="tbl">${head}<tbody>${pl.map(tr).join("")}</tbody></table></details>` : ""}
</div>`;
}).join("\n");
const newerList = newer.map((r) => `<li><span class="p">${NAME[r.project]}</span> <code>${esc(r.file)}</code> <span class="where">${r.why.includes("older template") ? "same as an older suite version" : "the project never changed it"}</span></li>`).join("");

function q(k, legend, why, opts) {
  const labels = opts.map(([v, t], i) => `<label class="opt"><input type="radio" name="${k}" value="${esc(v)}"${i === 0 ? " checked" : ""}><span>${esc(t)}${i === 0 ? ' <span class="rec">Recommended</span>' : ""}</span></label>`).join("")
    + `<label class="opt"><input type="radio" name="${k}" value="Not sure, ticket it"><span>Not sure, ticket it</span></label>`;
  return `<fieldset><legend>${esc(legend)}</legend><p class="why">${esc(why)}</p>${labels}</fieldset>`;
}
const QS = [
  ["q1", "1. Titan Time's names in the suite's own files",
    "The suite's engine still names Titan Time's pages, roles and people in comments, in a few test files and in one setting (the role pages are shown as by default). Every project now gets a locked copy, so those names reach WebCoQuote, whose mirror must not carry them. About 90 rows above depend on this.",
    [["Neutral everywhere", "Make the suite neutral everywhere, comments included, written fresh rather than copied from WebCoQuote's wording"], ["Keep the 'first measured on' notes", "Neutral code and examples, but keep the short notes that say where a rule was first measured"]]],
  ["q2", "2. Projects on different Studio Pro versions",
    "Titan Time and WebCoQuote are on 11.12; Ameristar and Brookfield on 11.15, which the suite's engine was built on. A few parts behave differently between them (for example how the error check asks Studio Pro, and a widget's client functions). Several of WebCoQuote's improvements were only ever seen on 11.12.",
    [["Both, with a switch", "One engine that works on both, with a version switch where they differ, proven on copies of all four"], ["11.15 only", "Keep the engine on 11.15 and move Titan Time and WebCoQuote to 11.15 first (a ticket each)"]]],
  ["q3", "3. WebCoQuote's new screen abilities",
    "Snippets on pages, sliding side menus, six more standard parts, the stock Atlas layouts, glyph icons, filtering by a linked item, planned roles and pick lists, and a port that sends nothing when nothing changed. They are general, but they are all of one project's work, seen on 11.12. WebCoQuote cannot move to the suite without them.",
    [["Take them now", "Take them into the suite in this ticket"], ["Own ticket", "Their own ticket, next after this one; WebCoQuote waits for it before it moves"]]],
  ["q4", "4. Switches the suite grows so projects keep their own parts",
    "The role pages are shown as by default, planned roles, a place for an app's own widgets, an app's own pop-up layout, the tab title from the app's name, extra test pages, and WebCoQuote's 'never write to the app' and 'never push the mirror' rules. Without them those rows cannot be project-owned.",
    [["Here", "Add them in this ticket"], ["Own ticket", "Their own ticket"]]],
];

const tpl = fs.readFileSync(path.join(here, "..", "spb-126-gate-1.html"), "utf8");
let pageHead = tpl.slice(0, tpl.indexOf("<main>")).replace("<title>SPB-126 Gate 1</title>", "<title>SPB-126 Sort</title>").replace("main { max-width: 760px;", "main { max-width: 1120px;");
pageHead += `<style>
.grp { display: grid; gap: 10px; }
.grp h3 { font: 600 1.1rem/1.2 var(--display); margin: 0; }
.tbl { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.tbl th, .tbl td { text-align: left; vertical-align: top; padding: 8px 10px; border-top: 1px solid var(--line); font-size: 14px; }
.tbl th { font: 600 12px/1.3 var(--body); color: var(--muted); text-transform: uppercase; letter-spacing: .04em; border-top: 0; }
.tbl td.id { font: 500 12px/1.6 var(--mono); color: var(--muted); white-space: nowrap; }
.tbl tr.look td:first-child { box-shadow: inset 3px 0 0 var(--human); }
.tbl code { font: 500 12px/1.4 var(--mono); color: var(--muted); word-break: break-all; }
.tbl select { font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 2px 4px; max-width: 100%; }
.tbl select.changed { border-color: var(--human); outline: 1px solid var(--human); }
.p { font: 600 12px/1.5 var(--body); color: var(--accent); }
.where { color: var(--muted); }
.risk { margin-top: 4px; color: var(--human); font-size: 13px; }
details summary { cursor: pointer; color: var(--muted); font-size: 14px; padding: 4px 0; }
details[open] summary { margin-bottom: 8px; }
ul.newer { margin: 0; padding-left: 18px; columns: 2 320px; font-size: 14px; }
ul.newer code { font: 500 12px/1.4 var(--mono); }
.counts { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 14px; color: var(--muted); }
.counts b { color: var(--ink); }
@media (max-width: 720px) {
  .tbl thead { display: none; }
  .tbl, .tbl tbody, .tbl tr, .tbl td { display: block; width: 100%; }
  .tbl tr { border-top: 1px solid var(--line); padding: 6px 0; }
  .tbl td { border: 0; padding: 3px 10px; }
}
</style>
`;
const body = `<main>
  <header>
    <span class="eyebrow">SPB-126 · The sort · waiting for your approval</span>
    <h1>Each project's change to the screen engine, and where it goes</h1>
  </header>
  <section class="summary">
    <p>Every file where a project's screen copy differs from the suite's engine is below, with a recommended call: <b>into the suite</b> so every project gets it, <b>the project's own</b> (moved to that project's files or a setting), or <b>dropped</b> because the suite's version is better. Nothing is merged until you approve this page.</p>
    <p>${newer.length} differences are simply the suite being newer (the project never touched the file), listed at the bottom. Rows with a purple edge are the ${look} where your call matters; the rest are folded under each area. Change any call you disagree with; the changed ones are copied with your answers. The four questions first decide whole groups of rows.</p>
    <div class="counts"><span><b>${rows.length + newer.length}</b> rows</span><span><b>${counts.suite}</b> into the suite</span><span><b>${counts.project}</b> project's own</span><span><b>${counts.drop + newer.length}</b> take the suite's</span><span><b>${look}</b> for your look</span></div>
  </section>
  <section><h2>Questions</h2><form id="answers">${QS.map((x) => q(...x)).join("")}</form></section>
  <section><h2>The rows</h2>${groups}</section>
  <section><h2>The suite is simply newer (${newer.length})</h2><details><summary>Show the list</summary><ul class="newer">${newerList}</ul></details></section>
  <section>
    <fieldset><legend>Anything else?</legend><textarea id="notes" placeholder="Corrections, or just 'approved'."></textarea></fieldset>
    <div class="actions"><button type="button" id="copy">Copy answers</button><span id="status" role="status"></span></div>
    <textarea id="out" hidden readonly></textarea>
  </section>
</main>
<script>
document.querySelectorAll('select[data-id]').forEach((s) => s.addEventListener('change', () => s.classList.toggle('changed', s.value !== s.dataset.orig)));
document.getElementById('copy').addEventListener('click', async () => {
  const pick = (n) => (document.querySelector('input[name="' + n + '"]:checked') || {}).value || '(none)';
  const changed = [...document.querySelectorAll('select[data-id]')].filter((s) => s.value !== s.dataset.orig).map((s) => s.dataset.id + ' ' + s.dataset.file + ': ' + s.dataset.orig + ' -> ' + s.value);
  const notes = document.getElementById('notes').value.trim();
  const text = ['SPB-126 sort answers',
    '1. Titan names in the suite: ' + pick('q1'), '2. Studio Pro versions: ' + pick('q2'),
    '3. WebCoQuote new abilities: ' + pick('q3'), '4. Switches: ' + pick('q4'),
    'Changed calls: ' + (changed.length ? '\\n  ' + changed.join('\\n  ') : 'none'),
    'Notes: ' + (notes || '(none)')].join('\\n');
  const status = document.getElementById('status'); const out = document.getElementById('out');
  try { await navigator.clipboard.writeText(text); out.hidden = true; status.textContent = 'Copied. Paste it into the chat.'; }
  catch { out.value = text; out.hidden = false; out.rows = 8; out.select(); status.textContent = 'Copy was blocked. The text is selected below, press Ctrl+C.'; }
});
</script>
`;
fs.writeFileSync(path.join(here, "..", "spb-126-sort.html"), pageHead + body);
console.log("rows", rows.length, "newer", newer.length, counts, "look", look);
