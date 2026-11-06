// Writes one of a ticket's review pages into the workspace's served folder (config.mjs), where serve.mjs serves
// it to Josh's browser over the ssh forward. Pages: plan (Gates 1–2), mirror (Gate 3), summary (Gate 7), and
// parked (written by park.mjs).
// Usage: node page.mjs plan|mirror|summary|parked <manifest.json>
// Manifests (paths are absolute, or relative to the manifest):
//   plan    { ticket, title }   shows the workspace plan file (<workspace>/work/plans/<ticket>.md) as written
//   mirror  { ticket, title, changed, pages: [{ page, role, path, before, after }], cannotShow: [..] }
//           `path` is the page's path in the mirror's dev server, shown as text, not a link: nothing serves the
//           mirror during the approval wait (SPB-133); `before`/`after` are screenshot files
//   summary { ticket, title, summaryFile, recording, commit: { repo, sha } }   recording may be null
//   parked  { ticket, step, why, evidence, restore, discarded, parkedAt }
// Writes <servedDir>/<ticket>/<kind>.html, copies images and video next to it, and rewrites <servedDir>/index.html.
// The plan and mirror pages carry the hash of what they show (approvals.mjs), which the Approve button sends.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { cfg, mirrorHash, planPath, planTextHash } from "./approvals.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const [kind, manifestPath] = process.argv.slice(2);
if (!["plan", "mirror", "summary", "parked"].includes(kind) || !manifestPath) {
  console.error("Usage: node page.mjs plan|mirror|summary|parked <manifest.json>");
  process.exit(1);
}
const mdir = path.dirname(path.resolve(manifestPath));
const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const abs = (p) => (path.isAbsolute(p) ? p : path.join(mdir, p));
if (!/^[A-Za-z0-9._-]+$/.test(m.ticket ?? "")) throw new Error(`ticket must be a plain id, got ${JSON.stringify(m.ticket)}`);
const outDir = path.join(cfg.servedDir, m.ticket);
fs.mkdirSync(outDir, { recursive: true });

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// copy a file next to the page under a fixed name, so the page never points outside the served folder
// Only pictures and video: anything else (an .html "screenshot") would be served as a page on the review origin.
function publish(file, name) {
  const src = abs(file);
  if (!fs.existsSync(src)) throw new Error(`Missing file: ${src}`);
  const ext = path.extname(src).toLowerCase();
  if (![".png", ".jpg", ".webm", ".mp4"].includes(ext)) throw new Error(`Only .png, .jpg, .webm or .mp4 can go on a page, not ${src}`);
  const dest = name + ext;
  fs.copyFileSync(src, path.join(outDir, dest));
  return dest;
}
const md = (text) => `<pre class="md">${esc(text)}</pre>`;

function shell(title, eyebrow, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Condensed:wght@600;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap">
<link rel="stylesheet" href="../box.css">
</head>
<body>
<main>
  <nav class="crumbs"><a href="../index.html">All tickets</a> · <a href="plan.html">Plan</a> · <a href="mirror.html">Mirror</a> · <a href="summary.html">Summary</a></nav>
  <header class="stack"><span class="eyebrow">${esc(eyebrow)}</span><h1>${esc(title)}</h1></header>
${body}
  <section class="card" id="approval" data-ticket="${esc(m.ticket)}" data-gate="${esc(kind)}" data-hash="" hidden></section>
</main>
<script src="https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js"></script>
<script src="../render.js"></script>
<script src="../approve.js"></script>
</body>
</html>
`;
}

let body, hash;
if (kind === "plan") {
  const plan = fs.readFileSync(planPath(m.ticket), "utf8");
  hash = planTextHash(plan);
  body = `  <section class="card"><span class="kind">Gates 1–2 · the plan</span>
    <p class="muted">The plan file as the box wrote it (<code>${esc(path.basename(planPath(m.ticket)))}</code>). Nothing has been built yet.</p>
    ${md(plan)}
  </section>`;
} else if (kind === "mirror") {
  // pictures left from an earlier version of this page would count in its hash without being shown
  for (const f of fs.readdirSync(outDir).filter((f) => /^(before|after)-\d+\.\w+$/.test(f))) fs.rmSync(path.join(outDir, f));
  const rows = m.pages.map((p, i) => {
    const before = publish(p.before, `before-${i + 1}`), after = publish(p.after, `after-${i + 1}`);
    // No live link (SPB-133): nothing serves the mirror while the page waits for approval (the run stops the
    // dev server it started when Phase B ends), so the screenshots are the evidence. The path is shown as text.
    return `  <section class="card"><span class="kind">${esc(p.page)} · as ${esc(p.role)}</span>
    ${p.path ? `<p class="muted">In the mirror at <code>${esc(p.path)}</code> (not served while this page waits).</p>` : ""}
    <div class="pair">
      <figure><figcaption>Before</figcaption><a href="${before}"><img src="${before}" alt="${esc(p.page)} as ${esc(p.role)}, before" loading="lazy"></a></figure>
      <figure><figcaption>After</figcaption><a href="${after}"><img src="${after}" alt="${esc(p.page)} as ${esc(p.role)}, after" loading="lazy"></a></figure>
    </div>
  </section>`;
  }).join("\n");
  body = `  <section class="card"><span class="kind">Gate 3 · built in the mirror, not the app</span>
    <p>${esc(m.changed)}</p>
    <div class="needs"><strong>What the mirror can't show for this change</strong><ul>${m.cannotShow.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>
  </section>
${rows}`;
} else if (kind === "parked") {
  body = `  <section class="card"><span class="kind">Parked · a setup gap</span>
    <p>The box stopped at <strong>${esc(m.step)}</strong>, because it has no reliable way to do that step yet.</p>
    <div class="needs"><strong>Why</strong><p>${esc(m.why)}</p></div>
    ${m.evidence ? `<p class="muted">What was tried: ${esc(m.evidence)}</p>` : ""}
    <p>Nothing was pushed. The app was put back to where the ticket started (<code>${esc(m.restore.slice(0, 10))}</code>), discarding:</p>
    <pre class="stat">${esc(m.discarded || "(nothing had changed)")}</pre>
    <p class="muted">Parked ${esc(new Date(m.parkedAt).toLocaleString())}.</p>
  </section>`;
} else {
  const summary = fs.readFileSync(abs(m.summaryFile), "utf8");
  const git = (...a) => execFileSync("git", ["-C", abs(m.commit.repo), ...a], { encoding: "utf8" }).trim();
  const sha = git("rev-parse", m.commit.sha);
  const subject = git("log", "-1", "--format=%s", sha);
  const branches = git("branch", "-r", "--contains", sha).split("\n").map((s) => s.trim()).filter(Boolean);
  const stat = git("show", "--stat", "--format=", sha);
  const video = m.recording
    ? `<video controls preload="metadata" src="${publish(m.recording, "demo")}"></video>`
    : `<p class="muted">No recording yet.</p>`;
  // Gate 6's screens as each role, when role-screens.mjs has written them beside the page
  const shotsFile = path.join(outDir, "screens.json");
  const shots = fs.existsSync(shotsFile) ? JSON.parse(fs.readFileSync(shotsFile, "utf8")) : [];
  const screensCard = shots.length ? `  <section class="card"><span class="kind">The changed screens, as each role</span>
    <div class="pair">${shots.map((s) => s.missing
      ? `<figure><figcaption>${esc(s.role)} · ${esc(s.screen)}</figcaption><p class="err">Not reached: ${esc(s.missing)}</p></figure>`
      : `<figure><figcaption>${esc(s.role)} · ${esc(s.screen)}</figcaption><a href="${esc(s.file)}"><img src="${esc(s.file)}" alt="${esc(s.screen)} as ${esc(s.role)}" loading="lazy"></a></figure>`).join("")}</div>
  </section>\n` : "";
  body = `  <section class="card"><span class="kind">Gate 7 · what changed</span>${md(summary)}</section>
  <section class="card"><span class="kind">The demo recording</span>${video}</section>
${screensCard}
  <section class="card"><span class="kind">The commit</span>
    <p><code>${esc(sha.slice(0, 10))}</code> ${esc(subject)}</p>
    <p class="muted">On: ${branches.length ? branches.map((b) => `<code>${esc(b)}</code>`).join(" ") : "no remote branch yet"}</p>
    <pre class="stat">${esc(stat)}</pre>
  </section>`;
}

const titles = { plan: "Plan", mirror: "Mirror", summary: "Summary", parked: "Parked" };
let html = shell(`${m.ticket} ${titles[kind]}`, `${m.ticket} · ${titles[kind]}`, body);
if (kind === "mirror") hash = mirrorHash(m.ticket, html);
if (hash) html = html.replace('data-hash=""', `data-hash="${hash}"`);
fs.writeFileSync(path.join(outDir, `${kind}.html`), html);
fs.copyFileSync(path.join(here, "box.css"), path.join(cfg.servedDir, "box.css"));
for (const f of ["approve.js", "render.js"]) fs.copyFileSync(path.join(here, f), path.join(cfg.servedDir, f));

// the index: one row per ticket folder, with the pages it has
const tickets = fs.readdirSync(cfg.servedDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const row = (t) => {
  const have = ["plan", "mirror", "summary", "parked"].filter((k) => fs.existsSync(path.join(cfg.servedDir, t, `${k}.html`)));
  const parked = have.includes("parked") ? ` <span class="kind">Parked: a setup gap</span>` : "";
  return `<li><strong>${esc(t)}</strong>${parked} ${have.map((k) => `<a href="${esc(t)}/${k}.html">${titles[k]}</a>`).join(" · ")}</li>`;
};
fs.writeFileSync(path.join(cfg.servedDir, "index.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Box Review Pages</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Condensed:wght@600;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap">
<link rel="stylesheet" href="box.css"></head>
<body><main><header class="stack"><span class="eyebrow">Studio Pro box</span><h1>Review pages</h1></header>
<section class="card"><ul class="tickets">${tickets.map(row).join("")}</ul></section></main></body></html>
`);
console.log(path.join(outDir, `${kind}.html`));
