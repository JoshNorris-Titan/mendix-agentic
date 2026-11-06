---
id: SPB-146
title: "Suite next-task skill — takes the top of a list each project keeps, filled by that project's own rules"
type: story
status: done
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, skill]
depends_on: []
requested_by: 
---

# SPB-146 — Suite next-task skill — takes the top of a list each project keeps, filled by that project's own rules

## Context

Josh asked on 2026-11-04 for the `/next-task` skill he has used on Titan Time and other projects to
be part of the suite, with the general structure set up once and the details left to each project:

- **Each project keeps its own list** in a file it manages (the queue of what to do next, in order).
- **Each project has its own rules for how that list gets filled** (for example, Titan Time from
  its Jira board; another project by hand or from another source).
- The suite skill reads the list, takes the top item, reads it in full, and starts it at Gate 1.

Today the plan goes the other way: SPB-112 and SPB-137 retire Titan Time's `next-task` in favour
of the suite's `next-ticket` (Jira only, board set in `mendix-project.json` under `jira`). That
covers projects whose list *is* a Jira column, but not a list the project keeps itself or fills
by its own rules. Without this ticket, `/next-task` disappears from Titan Time at SPB-137 and no
project has a file-backed queue.

Filed only, not worked (Josh, 2026-11-04).

## Acceptance criteria

- [x] The suite has a `next-task` skill (plugin release: version bump, `CHANGELOG.md` entry, plugin tests pass).
- [x] Where a project's list lives is a setting in `.claude/mendix-project.json`, with a default path, and the suite ships a template for the list file's structure (ordered items, each with an id/title, source, and an on-hold/parked marker).
- [x] The rules for filling the list are a project rule (in the project's own `CLAUDE.md` or `workflow.rules`), not suite text; the skill reads and follows them, and the suite README says how a project writes them.
- [x] The skill takes the first item in list order without re-sorting or skipping; a parked or on-hold item makes it stop and ask; an empty or missing list says so in one line and stops.
- [x] The taken item starts at `mendix-agentic:gate-1-understand`; the skill never edits an outside board (status, assignee, comments).
- [x] How it relates to `next-ticket` is decided and written down (one calls the other, Jira becomes one fill rule, or both stay), and SPB-112 / SPB-137 are updated so Titan Time keeps a working `/next-task`.
- [x] Proven on the throwaway app (SPB-011) or a proof copy with a sample list, with the run recorded in Notes.

## Notes

- Existing pieces to build from: Titan Time's `main/.claude/skills/next-task/SKILL.md` (Jira rank order, parked check, Gate 1 hand-off) and the suite's `plugins/mendix-agentic/skills/next-ticket/SKILL.md`.
- Related: SPB-112 (merge drifted copies), SPB-137 (move Titan Time onto the suite), `planning/reviews/spb-098-sort.html` (next-task / jira-board rows).

Work 2026-11-05: merged in 4221e26 (e5036e0 + review fix e09820d). Decision on next-ticket: both stay; new setting `nextTask.from` = "list" (default) | "jira"; with "jira" next-task hands straight to next-ticket. Titan Time keeps /next-task by setting `"nextTask": { "from": "jira" }` - nothing in TT's own files needs to name next-task, so no conflict with SPB-148. Throwaway proof (temp copy of spb-throwaway settings with a sample list + CLAUDE.md fill rule): missing, empty, out-of-order (takes first as written), on-hold top item stops, from:jira hands over; planning/reviews/spb-146-evidence/throwaway-proof.txt. next-task.test.mjs 10/10. Fresh-context review found heading matching too loose and parked-in-note not detected; both fixed (e09820d). Remaining: release, then TT setting.

Closed 2026-11-05: shipped in 1.18.0; Titan Time sets nextTask.from jira; SPB-112/137 updated. Live run through Gate 1 is SPB-187.
