#!/usr/bin/env node
// "What should I work on now?" — roadmap, work in progress, the ready queue, signals.
// Model lives in .claude/lib/tickets.js, shared with the `ticket` and `finish` skills.
//
//   node now.js          roadmap, in progress, ready queue in pick order, signals
//   node now.js next     just the single recommended ticket id (for scripting)

const L = require("../../lib/tickets.js");

const {
  ACTIVE, CLOSED, PRIORITIES,
  loadAll, blockedBy, idNum, epicOrder, currentEpic,
} = L;

// -------------------------------------------------------------------- printing

function ticketLine(t) {
  const bits = [t.fm.type, t.fm.priority, t.fm.estimate].filter(Boolean).join(", ");
  return `${t.fm.id}  ${t.fm.title}  [${bits}]`;
}

function printAc(t, indent = "    ") {
  if (!t.ac.length) {
    console.log(`${indent}(no acceptance criteria — this ticket is not actually ready)`);
    return;
  }
  const done = t.ac.filter((c) => c.done).length;
  console.log(`${indent}acceptance: ${done}/${t.ac.length} ticked`);
  for (const c of t.ac) console.log(`${indent}  [${c.done ? "x" : " "}] ${c.text}`);
}

function say(ok, okMsg, warnMsg) {
  console.log(ok ? `  ok    ${okMsg}` : `  WARN  ${warnMsg}`);
}

// ---------------------------------------------------------------------- queue

// The pick order. Priority first; then spikes, because PLAN.md's rule is to retire
// risk before building; then the current epic before later ones; then id. This is
// the whole "what's next" algorithm — the queue is the plan.
function readyQueue(all) {
  const current = currentEpic(all);
  const order = epicOrder(all).map((e) => e.fm.id);
  const epicRank = (t) => {
    const i = order.indexOf(t.fm.epic);
    return i === -1 ? order.length : i; // no epic sorts last
  };
  const spikeRank = (t) => (t.fm.type === "spike" ? 0 : 1);
  const prioRank = (t) => {
    const i = PRIORITIES.indexOf(t.fm.priority);
    return i === -1 ? PRIORITIES.length : i;
  };
  return all
    .filter((t) => t.fm.status === "ready" && t.fm.type !== "epic")
    .map((t) => ({
      t,
      blockers: blockedBy(t, all),
      laterEpic: !!(current && t.fm.epic && t.fm.epic !== current.fm.id && epicRank(t) > order.indexOf(current.fm.id)),
    }))
    .sort(
      (a, b) =>
        prioRank(a.t) - prioRank(b.t) ||
        spikeRank(a.t) - spikeRank(b.t) ||
        epicRank(a.t) - epicRank(b.t) ||
        idNum(a.t.fm.id) - idNum(b.t.fm.id)
    );
}

// ------------------------------------------------------------------------ now

async function cmdNow() {
  const { tickets: all, problems } = loadAll();
  const current = currentEpic(all);

  console.log("=".repeat(68));
  console.log("ROADMAP — epics in dependency order");
  console.log("=".repeat(68));
  for (const e of epicOrder(all)) {
    const kids = all.filter((t) => t.fm.epic === e.fm.id);
    const done = kids.filter((t) => CLOSED.includes(t.fm.status)).length;
    const mark = current && e.fm.id === current.fm.id ? " <== current" : "";
    const deps = (e.fm.depends_on || []).length ? `  after ${e.fm.depends_on.join(", ")}` : "";
    console.log(`  ${e.fm.status.padEnd(12)} ${e.fm.id}  ${e.fm.title}  (${done}/${kids.length})${deps}${mark}`);
  }
  if (current) {
    console.log(`\nCURRENT EPIC: ${current.fm.id} — ${current.fm.title}`);
    printAc(current, "  ");
  }

  const wip = all.filter((t) => ACTIVE.includes(t.fm.status) && t.fm.type !== "epic");

  console.log(`\nIN PROGRESS (${wip.length})`);
  if (!wip.length) console.log("  nothing open");
  for (const t of wip) {
    console.log(`  ${t.fm.status.padEnd(12)} ${ticketLine(t)}`);
    printAc(t);
  }

  const blocked = all.filter((t) => t.fm.status === "blocked");
  if (blocked.length) {
    console.log(`\nBLOCKED (${blocked.length})`);
    for (const t of blocked) {
      console.log(`  ${ticketLine(t)}`);
      console.log(`    ${t.notes ? t.notes.split("\n")[0] : "NO REASON RECORDED"}`);
    }
  }

  const queue = readyQueue(all);
  console.log(`\nREADY — in pick order (${queue.length})`);
  if (!queue.length) console.log("  nothing ready");
  for (const { t, blockers, laterEpic } of queue) {
    const tags = [];
    if (t.fm.type === "spike") tags.push("spike");
    if (blockers.length) tags.push(`blocked by ${blockers.join(", ")}`);
    if (laterEpic) tags.push("later epic");
    console.log(`  ${ticketLine(t)}${tags.length ? `  << ${tags.join("; ")}` : ""}`);
    const epic = all.find((e) => e.fm.id === t.fm.epic);
    if (epic) console.log(`    epic: ${epic.fm.id} ${epic.fm.title}`);
  }

  const startable = queue.filter((r) => !r.blockers.length);
  console.log("\nSIGNALS");
  say(startable.length > 0, `ready queue: ${startable.length} startable`,
    "ready queue is DRY — nothing can be picked up. Groom the backlog before starting anything.");
  say(wip.length <= 1, `WIP: ${wip.length}`,
    `WIP is ${wip.length} — the board is lying. Finish or park something.`);
  for (const t of blocked) {
    if (!t.notes) say(false, "", `${t.fm.id} is blocked with no reason recorded.`);
  }
  for (const t of all) {
    if (t.fm.status === "ready" && !t.ac.length) say(false, "", `${t.fm.id} is ready with no acceptance criteria.`);
  }
  for (const p of problems) say(false, "", p);
  // Studio Pro releases with no row in the version table (SPB-262): from a saved answer, so it never waits for the network
  const releases = await import("../../../planning/tools/new-releases.mjs").then((m) => m.nowLine(), () => null);
  if (releases) say(false, "", releases);

  if (!wip.length && startable.length) {
    console.log(`\nNEXT: ${startable[0].t.fm.id} — ${startable[0].t.fm.title}`);
    console.log(`  node .claude/skills/ticket/ticket.js set ${startable[0].t.fm.id} status=in-progress`);
  }
  console.log("");
}

function cmdNext() {
  const { tickets: all } = loadAll();
  const wip = all.filter((t) => ACTIVE.includes(t.fm.status) && t.fm.type !== "epic");
  if (wip.length) {
    console.log(wip[0].fm.id);
    return;
  }
  const startable = readyQueue(all).filter((r) => !r.blockers.length);
  if (!startable.length) {
    console.error("ready queue is dry");
    process.exit(1);
  }
  console.log(startable[0].t.fm.id);
}

const [cmd] = process.argv.slice(2);
if (cmd === "next") cmdNext();
else cmdNow();
