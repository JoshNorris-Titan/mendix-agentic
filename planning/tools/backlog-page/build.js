// Builds Josh's backlog page from planning/tickets/: every open ticket, grouped by area (areas.json).
// ticket.js runs it after every board change. By hand: node planning/tools/backlog-page/build.js [out.html]
// Writes <home>/Desktop/artifacts/mendix-suite-backlog.html, the folder the studio boxes serve on port 8765.
const fs = require("fs");
const os = require("os");
const path = require("path");
const L = require("../../../.claude/lib/tickets.js");

const section = (body, name) => (body.match(new RegExp(`## ${name}\\n([\\s\\S]*?)(?=\\n## |$)`)) || [])[1]?.trim() || "";

function render(all, now = new Date()) {
  const open = all.filter((t) => !["done", "cancelled"].includes(t.fm.status)).map(({ fm, body }) => {
    const b = String(body || "").replace(/\r/g, "");
    const list = (v) => (Array.isArray(v) ? v : String(v || "").replace(/[[\]]/g, "").split(",").map((x) => x.trim()).filter(Boolean));
    const ac = section(b, "Acceptance criteria").split(/\n(?=- \[)/).map((x) => x.match(/^- \[([ xX])\] ([\s\S]*)/)).filter(Boolean)
      .map((m) => [m[1] !== " ", m[2].replace(/\s+/g, " ").trim()]);
    // a ticket with no Context heading keeps its why between the title and the first heading
    const intro = b.replace(/^\s*# .*\n/, "").split(/\n## /)[0].replace(/^## [\s\S]*/, "").trim();
    return { id: fm.id, title: fm.title, type: fm.type, status: fm.status, priority: fm.priority, estimate: fm.estimate || "",
      labels: list(fm.labels), depends_on: list(fm.depends_on), context: section(b, "Context") || intro, ac, notes: section(b, "Notes") };
  });
  const { areas } = JSON.parse(fs.readFileSync(path.join(__dirname, "areas.json"), "utf8"));
  const num = (t) => Number(t.id.slice(4));
  const left = new Map(open.map((t) => [num(t), t]));
  const groups = areas.map((a) => [a.name, a.tickets.filter((n) => left.delete(n))]);
  for (const t of [...left.values()]) {
    const i = areas.findIndex((a) => t.labels.some((l) => a.labels.includes(l)));
    if (i >= 0) { groups[i][1].push(num(t)); left.delete(num(t)); }
  }
  if (left.size) groups.push(["Other", [...left.keys()]]);
  const js = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
  return fs.readFileSync(path.join(__dirname, "template.html"), "utf8")
    .replace("/*DATA*/", () => js(open)).replace("/*WHEN*/", () => js(now.toISOString())).replace("/*GROUPS*/", () => js(groups.filter((g) => g[1].length)));
}

function build(all, out = path.join(os.homedir(), "Desktop", "artifacts", "mendix-suite-backlog.html")) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, render(all));
  return out;
}

module.exports = { build, render };
if (require.main === module) console.log(`Wrote ${build(L.loadAll().tickets, process.argv[2])}`);
