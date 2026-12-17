#!/usr/bin/env node
// Ticket tracker for the mendix-agentic plan (planning/tickets/).
// Plain markdown files with frontmatter, one file per ticket. Model lives in
// .claude/lib/tickets.js so this and the `now` skill can't drift apart.
//
//   node ticket.js new --title "..." [--type task] [--epic SPB-001] ...
//   node ticket.js list [--status ready] [--epic SPB-001] [--type epic]
//   node ticket.js show SPB-008
//   node ticket.js set SPB-008 status=in-progress priority=P0
//   node ticket.js index
//   node ticket.js validate

const fs = require("fs");
const path = require("path");
const L = require("../../lib/tickets.js");

const {
  TICKETS_DIR, INDEX_FILE, STATUSES, TYPES, PRIORITIES, ESTIMATES,
  ACTIVE, CLOSED, FM_KEYS, ARRAY_KEYS, idNum, slug, issuedMark,
  loadAll, find, writeTicket, nextId, blockedBy, findCycles, fmToText,
} = L;

// --------------------------------------------------------------------- index

function row(t) {
  return `| [${t.fm.id}](${t.file}) | ${t.fm.title} | ${t.fm.type} | ${t.fm.status} | ${t.fm.priority || ""} | ${t.fm.estimate || ""} |`;
}

const HEAD = "| ID | Title | Type | Status | P | Est |\n| --- | --- | --- | --- | --- | --- |";

function buildIndex(all) {
  const open = all.filter((t) => !CLOSED.includes(t.fm.status));
  const lines = [];

  lines.push("<!-- GENERATED FILE — do not edit by hand.");
  lines.push("     Regenerate with: node .claude/skills/ticket/ticket.js index -->");
  lines.push("");
  lines.push("# Backlog");
  lines.push("");
  lines.push(`_${all.length} tickets, ${open.length} open._`);
  lines.push("");

  lines.push("## Status");
  lines.push("");
  lines.push("| Status | Count |");
  lines.push("| --- | --- |");
  for (const s of STATUSES) {
    const n = all.filter((t) => t.fm.status === s).length;
    if (n) lines.push(`| ${s} | ${n} |`);
  }
  lines.push("");

  const now = all.filter((t) => ACTIVE.includes(t.fm.status));
  lines.push("## Now");
  lines.push("");
  if (now.length) {
    lines.push(HEAD);
    now.forEach((t) => lines.push(row(t)));
  } else lines.push("_Nothing in progress._");
  lines.push("");

  const blocked = all.filter((t) => t.fm.status === "blocked");
  if (blocked.length) {
    lines.push("## Blocked");
    lines.push("");
    lines.push(HEAD);
    blocked.forEach((t) => lines.push(row(t)));
    lines.push("");
  }

  const ready = all.filter((t) => t.fm.status === "ready");
  lines.push("## Ready to pick up");
  lines.push("");
  if (ready.length) {
    lines.push(HEAD);
    ready.forEach((t) => lines.push(row(t)));
  } else lines.push("_Nothing marked ready._");
  lines.push("");

  lines.push("## By epic");
  lines.push("");
  for (const e of all.filter((t) => t.fm.type === "epic")) {
    const kids = all.filter((t) => t.fm.epic === e.fm.id);
    const doneCount = kids.filter((t) => t.fm.status === "done").length;
    lines.push(`### ${e.fm.id} — ${e.fm.title}`);
    lines.push("");
    lines.push(`_${e.fm.status} · ${doneCount}/${kids.length} done_`);
    lines.push("");
    if (kids.length) {
      lines.push(HEAD);
      kids.forEach((t) => lines.push(row(t)));
    } else lines.push("_No tickets yet._");
    lines.push("");
  }

  const orphans = all.filter((t) => t.fm.type !== "epic" && !t.fm.epic);
  if (orphans.length) {
    lines.push("### No epic");
    lines.push("");
    lines.push(HEAD);
    orphans.forEach((t) => lines.push(row(t)));
    lines.push("");
  }

  const closed = all.filter((t) => CLOSED.includes(t.fm.status));
  if (closed.length) {
    lines.push("## Closed");
    lines.push("");
    lines.push(HEAD);
    closed.forEach((t) => lines.push(row(t)));
    lines.push("");
  }

  return lines.join("\n");
}

function cmdIndex() {
  const { tickets, problems } = loadAll();
  fs.writeFileSync(INDEX_FILE, buildIndex(tickets), "utf8");
  console.log(`Wrote planning/${path.relative(L.ROOT, INDEX_FILE).split(path.sep).join("/")} — ${tickets.length} tickets.`);
  // Josh's backlog page follows the board. A page that can't be built never stops a ticket change, and an agent's
  // worktree (an older copy of the board) never overwrites it.
  if (!/[\\/]\.claude[\\/]worktrees[\\/]/.test(L.ROOT)) {
    try { console.log(`Wrote ${require("../../../planning/tools/backlog-page/build.js").build(tickets)}`); }
    catch (e) { console.log(`The backlog page wasn't rebuilt: ${e.message}`); }
  }
  if (problems.length) {
    console.log(`\n${problems.length} file problem(s) — run validate:`);
    problems.forEach((p) => console.log(`  ${p}`));
  }
}

// ------------------------------------------------------------------ commands

function parseFlags(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const key = argv[i].slice(2).replace(/-/g, "_");
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = "true";
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

function cmdNew(argv) {
  const f = parseFlags(argv);
  if (!f.title) die("new requires --title");
  noNewlines("title", f.title);

  const { tickets } = loadAll();
  const id = nextId(tickets);

  const fm = {
    id,
    title: f.title,
    type: check("type", f.type || "task", TYPES),
    status: check("status", f.status || "backlog", STATUSES),
    priority: check("priority", f.priority || "P2", PRIORITIES),
    epic: f.epic || "",
    estimate: f.estimate ? check("estimate", f.estimate, ESTIMATES) : "",
    assignee: f.assignee || "josh",
    labels: f.labels ? f.labels.split(",").map((s) => s.trim()) : [],
    depends_on: f.depends_on ? f.depends_on.split(",").map((s) => s.trim()) : [],
    requested_by: f.requested_by || "",
  };

  const body = [
    `# ${id} — ${f.title}`,
    "",
    "## Context",
    "",
    f.context || "_Why this exists, and what happens if it isn't done._",
    "",
    "## Acceptance criteria",
    "",
    "- [ ] ",
    "",
    "## Notes",
    "",
  ].join("\n");

  writeTicket({ path: path.join(TICKETS_DIR, `${id}-${slug(f.title)}.md`), fm, body });
  cmdIndex();
  console.log(`Created ${id}-${slug(f.title)}.md`);
}

function cmdSet(argv) {
  const [id, ...pairs] = argv;
  if (!id || !pairs.length) die("set requires a ticket id and at least one key=value");

  const { tickets } = loadAll();
  const t = find(tickets, id);
  if (!t) die(`No ticket ${id}`);

  // fmToText writes unknown keys back out, so without this a stray field (an old
  // `updated:` date, a typo made by hand) would survive a "successful" set.
  const stray = Object.keys(t.fm).filter((k) => !FM_KEYS.has(k));
  if (stray.length) {
    die(`${t.fm.id} has unknown field(s) ${stray.join(", ")} — remove them from the file first.`);
  }

  for (const p of pairs) {
    const i = p.indexOf("=");
    if (i === -1) die(`Expected key=value, got "${p}"`);
    const key = p.slice(0, i);
    const val = p.slice(i + 1);

    // A typo must fail loudly — silently writing `stauts: done` leaves the real
    // status untouched while the CLI reports success.
    if (!FM_KEYS.has(key)) {
      die(`Unknown field "${key}". Allowed: ${[...FM_KEYS].join(", ")}`);
    }
    noNewlines(key, val);
    if (key === "status") check("status", val, STATUSES);
    if (key === "type") check("type", val, TYPES);
    if (key === "priority") check("priority", val, PRIORITIES);
    if (key === "estimate" && val) check("estimate", val, ESTIMATES);

    t.fm[key] = ARRAY_KEYS.has(key)
      ? val.split(",").map((s) => s.trim()).filter(Boolean)
      : val;
  }

  // Closing requires the acceptance criteria to actually be met.
  if (t.fm.status === "done") {
    const unticked = t.ac.filter((c) => !c.done);
    if (!t.ac.length) die(`${t.fm.id} has no acceptance criteria — it cannot be "done".`);
    if (unticked.length) {
      die(
        `${t.fm.id} has ${unticked.length} unticked acceptance criteria:\n` +
          unticked.map((c) => `  [ ] ${c.text}`).join("\n") +
          `\nTick them in the file, or use status=cancelled with a reason in Notes.`
      );
    }
  }

  writeTicket(t);
  cmdIndex();
  console.log(`${t.fm.id} updated — ${pairs.join(", ")}`);
}

function cmdList(argv) {
  const f = parseFlags(argv);
  const { tickets, problems } = loadAll();
  let all = tickets;
  if (f.status) all = all.filter((t) => t.fm.status === f.status);
  if (f.type) all = all.filter((t) => t.fm.type === f.type);
  if (f.epic) all = all.filter((t) => t.fm.epic === f.epic.toUpperCase());
  if (!f.all && !f.status) all = all.filter((t) => !CLOSED.includes(t.fm.status));

  if (!all.length) {
    console.log("No tickets match.");
  } else {
    const w = Math.max(...all.map((t) => String(t.fm.title).length));
    for (const t of all) {
      const flag = t.fm.type === "epic" ? "#" : t.fm.type === "spike" ? "~" : " ";
      console.log(
        `${flag} ${t.fm.id}  ${String(t.fm.title).padEnd(w)}  ${String(t.fm.status).padEnd(11)} ${t.fm.priority || "  "}  ${t.fm.epic || ""}`
      );
    }
    console.log(`\n${all.length} ticket(s).`);
  }
  if (problems.length) console.log(`\n${problems.length} file problem(s) — run validate.`);
}

function cmdShow(argv) {
  const { tickets } = loadAll();
  const t = find(tickets, argv[0]);
  if (!t) die(`No ticket ${argv[0]}`);
  console.log(`--- ${t.file} ---\n`);
  console.log(fmToText(t.fm));
  console.log("\n" + t.body.trim());
}

function cmdValidate() {
  const { tickets: all, problems } = loadAll();
  const seen = new Map();

  for (const t of all) {
    const at = t.file;
    if (!t.fm.id) problems.push(`${at}: missing id`);
    if (seen.has(t.fm.id)) problems.push(`${at}: duplicate id ${t.fm.id} (also ${seen.get(t.fm.id)})`);
    seen.set(t.fm.id, at);
    if (!t.file.startsWith(`${t.fm.id}-`)) problems.push(`${at}: filename does not match id ${t.fm.id}`);
    if (!STATUSES.includes(t.fm.status)) problems.push(`${at}: bad status "${t.fm.status}"`);
    if (!TYPES.includes(t.fm.type)) problems.push(`${at}: bad type "${t.fm.type}"`);
    if (t.fm.priority && !PRIORITIES.includes(t.fm.priority)) problems.push(`${at}: bad priority "${t.fm.priority}"`);
    if (t.fm.estimate && !ESTIMATES.includes(t.fm.estimate)) problems.push(`${at}: bad estimate "${t.fm.estimate}"`);
    if (!String(t.fm.title || "").trim()) problems.push(`${at}: missing title`);
    if (t.fm.status === "ready" && !t.ac.length) problems.push(`${at}: ready with no acceptance criteria`);
    if (t.fm.status === "blocked" && !t.notes) problems.push(`${at}: blocked with no reason in Notes`);
    if (t.fm.status === "done") {
      const unticked = t.ac.filter((c) => !c.done).length;
      if (!t.ac.length) problems.push(`${at}: done with no acceptance criteria`);
      else if (unticked) problems.push(`${at}: done with ${unticked} unticked acceptance criteria`);
    }
  }

  for (const t of all) {
    if (t.fm.epic) {
      const parent = all.find((p) => p.fm.id === t.fm.epic);
      if (!parent) problems.push(`${t.file}: epic ${t.fm.epic} does not exist`);
      else if (parent.fm.type !== "epic") problems.push(`${t.file}: ${t.fm.epic} is not an epic`);
    }
    for (const dep of t.fm.depends_on || []) {
      const d = all.find((x) => x.fm.id === dep);
      if (!d) problems.push(`${t.file}: depends_on ${dep} does not exist`);
      else if (t.fm.status === "done" && !CLOSED.includes(d.fm.status)) {
        problems.push(`${t.file}: done, but depends on ${dep} which is ${d.fm.status}`);
      }
    }
  }

  for (const c of findCycles(all)) problems.push(`dependency cycle: ${c}`);

  // A ticket above the high-water mark was made by hand, or the mark was reset. Either
  // way the next `new` could hand out an id already in use and silently repoint every
  // depends_on aimed at it.
  const mark = issuedMark();
  if (mark !== null) {
    for (const t of all) {
      if (idNum(t.fm.id) > mark) {
        problems.push(`${t.file}: id is above tickets/.next-id (${mark}) — made by hand or the mark was reset; set .next-id to at least ${idNum(t.fm.id)}`);
      }
    }
  }

  if (!problems.length) {
    console.log(`OK — ${all.length} tickets, no problems.`);
    return;
  }
  problems.forEach((p) => console.log(`  ${p}`));
  console.log(`\n${problems.length} problem(s).`);
  process.exitCode = 1;
}

// ----------------------------------------------------------------------- cli

function noNewlines(key, value) {
  if (/[\r\n]/.test(String(value))) {
    die(`${key} cannot contain a newline — frontmatter is single-line. Put long text in the body.`);
  }
}

function check(label, value, allowed) {
  if (!allowed.includes(value)) die(`Invalid ${label} "${value}". Allowed: ${allowed.join(", ")}`);
  return value;
}

function die(msg) {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

const USAGE = `Ticket tracker — mendix-agentic plan

  new       --title "..." [--type ${TYPES.join("|")}] [--status ...] [--priority P0..P3]
            [--epic SPB-001] [--estimate S|M|L|XL] [--labels a,b]
            [--depends-on SPB-002] [--requested-by name] [--context "..."]
  list      [--status ...] [--type ...] [--epic SPB-001] [--all]
  show      SPB-008
  set       SPB-008 status=in-progress priority=P0
  index     regenerate planning/tickets/BACKLOG.md
  validate  ids, enums, references, cycles, unparseable files, done-with-unticked-boxes

For "what should I work on" use the \`now\` skill; for closing a ticket, \`finish\`.
`;

const [cmd, ...rest] = process.argv.slice(2);
try {
  switch (cmd) {
    case "new": cmdNew(rest); break;
    case "list": cmdList(rest); break;
    case "show": cmdShow(rest); break;
    case "set": cmdSet(rest); break;
    case "index": cmdIndex(); break;
    case "validate": cmdValidate(); break;
    default: console.log(USAGE);
  }
} catch (err) {
  die(err.message);
}
