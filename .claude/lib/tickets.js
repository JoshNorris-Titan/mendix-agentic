// Shared ticket model. Required by the `ticket`, `now` and `finish` skills so the
// schema, the status vocabulary and the parser can't drift between them.
// No dependencies. Node 18+.

const fs = require("fs");
const path = require("path");

// The plan lives in planning/ at the repository root; the skills sit at the root so a session opened there finds them.
const ROOT = path.resolve(__dirname, "../../planning");
const TICKETS_DIR = path.join(ROOT, "tickets");
const DECISIONS_DIR = path.join(ROOT, "decisions");
const INDEX_FILE = path.join(TICKETS_DIR, "BACKLOG.md");
const PREFIX = "SPB";
const NEXT_ID_FILE = path.join(TICKETS_DIR, ".next-id");

const STATUSES = ["backlog", "ready", "in-progress", "in-review", "blocked", "done", "cancelled"];
const TYPES = ["epic", "story", "task", "bug", "spike", "chore"];
const PRIORITIES = ["P0", "P1", "P2", "P3"];
// Sizes exist to flag when something is secretly an epic, not to forecast time.
// There is no clock on a ticket; see PLAN.md.
const ESTIMATES = ["S", "M", "L", "XL"];

// Statuses meaning "someone is actively carrying this". `blocked` is deliberately
// excluded — it is open work, but it is not work in progress, so it does not
// count toward the WIP limit.
const ACTIVE = ["in-progress", "in-review"];
const CLOSED = ["done", "cancelled"];
const OPEN_NOT_ACTIVE = ["backlog", "ready", "blocked"];

const FM_ORDER = [
  "id", "title", "type", "status", "priority", "epic",
  "estimate", "assignee", "labels", "depends_on", "requested_by",
];
// Anything outside this set is a typo, not a new field. Tickets carry no dates on
// purpose (NFF-035): nothing on the board measures time, and git already records
// when every change landed.
const FM_KEYS = new Set(FM_ORDER);
const ARRAY_KEYS = new Set(["labels", "depends_on"]);

// ------------------------------------------------------------------ frontmatter

function splitDoc(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  return m ? { fmText: m[1], body: m[2] } : null;
}

function unquote(s) {
  if (s.length > 1 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  if (s.length > 1 && s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1);
  return s;
}

function parseFm(text) {
  const out = {};
  const unknown = [];
  const orphanLines = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = line.indexOf(":");
    if (i === -1) {
      // A line with no colon is either a YAML block-list item or corrupted data.
      // Either way it is silently lost if we just skip it, so record it.
      orphanLines.push(trimmed);
      continue;
    }
    const key = line.slice(0, i).trim();
    const val = line.slice(i + 1).trim();
    if (!FM_KEYS.has(key)) unknown.push(key);
    if (val.startsWith("[") && val.endsWith("]")) {
      const inner = val.slice(1, -1).trim();
      out[key] = inner ? inner.split(",").map((s) => unquote(s.trim())).filter(Boolean) : [];
    } else {
      out[key] = unquote(val);
    }
  }
  return { fm: out, unknown, orphanLines };
}

// Newlines cannot be represented in this format. Refusing is the only safe answer —
// writing them silently drops every line after the first on the next read.
function fmVal(v) {
  if (Array.isArray(v)) return `[${v.join(", ")}]`;
  const s = String(v ?? "");
  if (/[\r\n]/.test(s)) {
    throw new Error("frontmatter values cannot contain newlines — put long text in the body");
  }
  if (/["':#]/.test(s) || s !== s.trim()) {
    return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return s;
}

function fmToText(fm) {
  const keys = [
    ...FM_ORDER.filter((k) => k in fm),
    ...Object.keys(fm).filter((k) => !FM_ORDER.includes(k)),
  ];
  return keys.map((k) => `${k}: ${fmVal(fm[k])}`).join("\n");
}

// ------------------------------------------------------------------------ body

function criteria(body) {
  const start = body.indexOf("## Acceptance criteria");
  if (start === -1) return [];
  const rest = body.slice(start + 1);
  const end = rest.indexOf("\n## ");
  const block = end === -1 ? rest : rest.slice(0, end);
  const out = [];
  for (const line of block.split(/\r?\n/)) {
    const m = /^\s*-\s*\[([ xX])\]\s*(.*)$/.exec(line);
    if (m && m[2].trim()) out.push({ done: m[1].toLowerCase() === "x", text: m[2].trim() });
  }
  return out;
}

function section(body, heading) {
  const start = body.indexOf(`## ${heading}`);
  if (start === -1) return "";
  const rest = body.slice(start + `## ${heading}`.length);
  const end = rest.indexOf("\n## ");
  return (end === -1 ? rest : rest.slice(0, end)).trim();
}

// ----------------------------------------------------------------------- store

const idNum = (id) => parseInt(String(id).replace(`${PREFIX}-`, ""), 10) || 0;
function slug(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

// Returns { tickets, problems }. A file that cannot be parsed becomes a problem
// rather than silently disappearing from every command.
function loadAll() {
  const problems = [];
  if (!fs.existsSync(TICKETS_DIR)) return { tickets: [], problems };

  const tickets = fs
    .readdirSync(TICKETS_DIR)
    .filter((f) => new RegExp(`^${PREFIX}-\\d+.*\\.md$`).test(f))
    .map((f) => {
      const full = path.join(TICKETS_DIR, f);
      const doc = splitDoc(fs.readFileSync(full, "utf8"));
      if (!doc) {
        problems.push(`${f}: cannot parse frontmatter (missing or malformed --- delimiters)`);
        return null;
      }
      const { fm, unknown, orphanLines } = parseFm(doc.fmText);
      for (const k of unknown) problems.push(`${f}: unknown frontmatter field "${k}"`);
      for (const l of orphanLines) problems.push(`${f}: frontmatter line has no key — data lost: "${l}"`);
      return {
        file: f,
        path: full,
        fm,
        body: doc.body,
        ac: criteria(doc.body),
        notes: section(doc.body, "Notes"),
        context: section(doc.body, "Context"),
      };
    })
    .filter(Boolean)
    .sort((a, b) => idNum(a.fm.id) - idNum(b.fm.id));

  return { tickets, problems };
}

function find(all, id) {
  const want = String(id || "").toUpperCase();
  const norm = want.startsWith(`${PREFIX}-`) ? want : `${PREFIX}-${want.padStart(3, "0")}`;
  return all.find((t) => String(t.fm.id).toUpperCase() === norm);
}

function writeTicket(t) {
  fs.writeFileSync(t.path, `---\n${fmToText(t.fm)}\n---\n\n${t.body.replace(/^\n+/, "")}`, "utf8");
}

// Ids are never reused. A high-water mark is persisted so that deleting the newest
// ticket cannot cause the next one to inherit its id — which would silently repoint
// every depends_on reference aimed at the old ticket.
// The highest id ever issued, or null if the mark has never been written.
function issuedMark() {
  try {
    return parseInt(fs.readFileSync(NEXT_ID_FILE, "utf8").trim(), 10) || 0;
  } catch {
    return null;
  }
}

function nextId(all) {
  const stored = issuedMark() || 0;
  const seen = all.reduce((max, t) => Math.max(max, idNum(t.fm.id)), 0);
  const n = Math.max(stored, seen) + 1;
  fs.writeFileSync(NEXT_ID_FILE, String(n), "utf8");
  return `${PREFIX}-${String(n).padStart(3, "0")}`;
}

function blockedBy(t, all) {
  return (t.fm.depends_on || []).filter((d) => {
    const dep = all.find((x) => x.fm.id === d);
    return dep && !CLOSED.includes(dep.fm.status);
  });
}

// Depth-first search for depends_on cycles. Returns an array of cycle paths.
function findCycles(all) {
  const byId = new Map(all.map((t) => [t.fm.id, t]));
  const cycles = [];
  const state = new Map(); // 1 = visiting, 2 = done

  function visit(id, stack) {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      const at = stack.indexOf(id);
      if (at !== -1) cycles.push([...stack.slice(at), id].join(" -> "));
      return;
    }
    state.set(id, 1);
    const t = byId.get(id);
    for (const dep of (t && t.fm.depends_on) || []) {
      if (byId.has(dep)) visit(dep, [...stack, id]);
    }
    state.set(id, 2);
  }

  for (const t of all) visit(t.fm.id, []);
  return [...new Set(cycles)];
}

// --------------------------------------------------------------------- roadmap

// Epics in dependency order, then id. This IS the roadmap: there is no separate
// stage marker to go stale. Epic order is advisory when picking work — a ticket's
// own depends_on is what actually blocks it — but the first open epic in this
// list is "the current one", and starting work outside it needs a stated reason.
function epicOrder(all) {
  const epics = all
    .filter((t) => t.fm.type === "epic")
    .sort((a, b) => idNum(a.fm.id) - idNum(b.fm.id));
  const ids = new Set(epics.map((e) => e.fm.id));
  const placed = new Set();
  const out = [];
  let progress = true;
  while (progress && out.length < epics.length) {
    progress = false;
    for (const e of epics) {
      if (placed.has(e.fm.id)) continue;
      const deps = (e.fm.depends_on || []).filter((d) => ids.has(d));
      if (deps.every((d) => placed.has(d))) {
        placed.add(e.fm.id);
        out.push(e);
        progress = true;
      }
    }
  }
  // A cycle among epics leaves some unplaced; append them so nothing disappears.
  for (const e of epics) if (!placed.has(e.fm.id)) out.push(e);
  return out;
}

function currentEpic(all) {
  return epicOrder(all).find((e) => !CLOSED.includes(e.fm.status)) || null;
}

module.exports = {
  ROOT, TICKETS_DIR, DECISIONS_DIR, INDEX_FILE, PREFIX,
  STATUSES, TYPES, PRIORITIES, ESTIMATES, ACTIVE, CLOSED, OPEN_NOT_ACTIVE,
  FM_ORDER, FM_KEYS, ARRAY_KEYS,
  splitDoc, parseFm, fmVal, fmToText, criteria, section,
  idNum, slug, issuedMark, loadAll, find, writeTicket, nextId,
  blockedBy, findCycles, epicOrder, currentEpic,
};
