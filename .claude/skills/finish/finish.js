#!/usr/bin/env node
// Close-out review data for a finished ticket. Prints what the ticket claimed,
// its epic and siblings, what it unblocks, the open tickets most likely to be
// affected, and the decision records — then the four reconcile questions.
// Model lives in .claude/lib/tickets.js, shared with the `ticket` and `now` skills.
//
//   node finish.js SPB-010          related open tickets only
//   node finish.js SPB-010 --all    every open ticket

const fs = require("fs");
const L = require("../../lib/tickets.js");

const { DECISIONS_DIR, CLOSED, loadAll, find, blockedBy } = L;

function ticketLine(t) {
  const bits = [t.fm.type, t.fm.priority, t.fm.estimate].filter(Boolean).join(", ");
  return `${t.fm.id}  ${t.fm.title}  [${bits}]`;
}

function printAc(t, indent = "  ") {
  if (!t.ac.length) {
    console.log(`${indent}(no acceptance criteria)`);
    return;
  }
  const done = t.ac.filter((c) => c.done).length;
  console.log(`${indent}acceptance: ${done}/${t.ac.length} ticked`);
  for (const c of t.ac) console.log(`${indent}  [${c.done ? "x" : " "}] ${c.text}`);
}

function cmdFinish(id, flags) {
  const { tickets: all, problems } = loadAll();
  const t = find(all, id);
  if (!t) {
    console.error(`No ticket ${id}`);
    process.exit(1);
  }

  console.log("=".repeat(68));
  console.log(`CLOSE-OUT REVIEW: ${t.fm.id} — ${t.fm.title}  (${t.fm.status})`);
  console.log("=".repeat(68));

  console.log("\nWHAT WAS CLAIMED");
  printAc(t);
  if (t.context) console.log(`\n  context: ${t.context.split("\n")[0]}`);
  if (t.notes) console.log(`  notes:   ${t.notes.split("\n")[0]}`);

  const epic = all.find((e) => e.fm.id === t.fm.epic);
  let siblings = [];
  if (epic) {
    siblings = all.filter((s) => s.fm.epic === epic.fm.id && s.fm.id !== t.fm.id);
    const stillOpen = siblings.filter((s) => !CLOSED.includes(s.fm.status));
    console.log(`\nEPIC: ${epic.fm.id} — ${epic.fm.title}`);
    printAc(epic);
    console.log(`\n  siblings (${siblings.length}):`);
    for (const s of siblings) console.log(`    ${s.fm.status.padEnd(12)} ${ticketLine(s)}`);

    if (!stillOpen.length) {
      console.log("\n  " + "*".repeat(60));
      console.log(`  * EPIC ${epic.fm.id} HAS NO OPEN CHILDREN LEFT — run the epic-close checklist.`);
      console.log(`  * Check the EPIC's own acceptance criteria above and write the retro into`);
      console.log(`  * ${epic.file}'s Notes section.`);
      console.log("  " + "*".repeat(60));
    }
  }

  const unblocked = all.filter(
    (x) => (x.fm.depends_on || []).includes(t.fm.id) && !CLOSED.includes(x.fm.status)
  );
  console.log(`\nUNBLOCKED BY THIS (${unblocked.length})`);
  for (const x of unblocked) {
    const still = blockedBy(x, all).filter((d) => d !== t.fm.id);
    console.log(
      `  ${x.fm.status.padEnd(12)} ${ticketLine(x)}` +
        (still.length ? `  << still blocked by ${still.join(", ")}` : "  << now startable")
    );
  }

  // Reviewing every open ticket project-wide stops being useful past ~20 tickets.
  // Default to what could plausibly be affected; --all restores the full dump.
  const open = all.filter((x) => !CLOSED.includes(x.fm.status) && x.fm.id !== t.fm.id && x.fm.type !== "epic");
  const relatedIds = new Set([
    ...siblings.map((s) => s.fm.id),
    ...unblocked.map((u) => u.fm.id),
    ...open.filter((x) => x.fm.status === "ready").map((x) => x.fm.id),
  ]);
  const shown = flags.all ? open : open.filter((x) => relatedIds.has(x.fm.id));

  console.log(
    `\nREVIEW THESE AGAINST THE QUESTIONS BELOW (${shown.length}` +
      (flags.all ? " — all open)" : ` of ${open.length} open — same epic, dependent, or ready; --all for everything)`)
  );
  for (const x of shown) {
    console.log(`  ${x.fm.status.padEnd(12)} ${ticketLine(x)}`);
    if (x.context) console.log(`      ${x.context.split("\n")[0].slice(0, 100)}`);
  }

  if (fs.existsSync(DECISIONS_DIR)) {
    const decisions = fs.readdirSync(DECISIONS_DIR).filter((f) => f.endsWith(".md") && !f.startsWith("_"));
    console.log(`\nDECISION RECORDS (${decisions.length}) — did this falsify an assumption in any? Did it confirm a proposed one?`);
    for (const d of decisions) {
      const raw = fs.readFileSync(`${DECISIONS_DIR}/${d}`, "utf8");
      const status = /\*\*Status:\*\*\s*([^\n]+)/.exec(raw);
      console.log(`  ${d}${status ? `  — ${status[1].trim().slice(0, 60)}` : ""}`);
    }
  } else {
    console.log("\nDECISION RECORDS — planning/decisions/ does not exist yet.");
  }

  if (problems.length) {
    console.log(`\nFILE PROBLEMS (${problems.length})`);
    problems.forEach((p) => console.log(`  ${p}`));
  }

  console.log(`
RECONCILE THE BOARD — answer all four, then act:
  1. DISCOVERED   Did finishing this reveal work with no ticket? Create it.
  2. INVALIDATED  Is any open ticket now unnecessary? Cancel it, with a reason.
  3. DEFERRABLE   Is anything in 'ready' no longer worth starting next? Move it to backlog.
  4. ASSUMPTIONS  Did this falsify a recorded decision? That is the reopening bar.
                  Did it confirm a 'proposed' one? Then mark it accepted.

Then:  node .claude/skills/ticket/ticket.js set ${t.fm.id} status=done
`);
}

const args = process.argv.slice(2);
const flags = { all: args.includes("--all") };
const positional = args.filter((a) => !a.startsWith("--"));
if (!positional[0]) {
  console.error("usage: node finish.js SPB-0XX [--all]");
  process.exit(1);
}
cmdFinish(positional[0], flags);
