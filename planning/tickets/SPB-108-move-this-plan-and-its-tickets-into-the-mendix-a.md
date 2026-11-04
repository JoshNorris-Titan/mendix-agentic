---
id: SPB-108
title: Move this plan and its tickets into the mendix-agentic repository
type: chore
status: in-review
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-108 — Move this plan and its tickets into the mendix-agentic repository

## Context

Josh chose (SPB-099 section 6) to move this plan into the suite's repository, so a ticket that
changes the suite sits beside the change and the work is backed up (this folder has no git remote). Decided in SPB-099 (2026-11-03); the record is `reviews/spb-099-proposal.html` and SPB-099's Notes.
Do it once the repository is renamed (SPB-100).

## Acceptance criteria

- [x] The tickets, `PLAN.md`, `reviews/` and the still-true research are in `planning/` in the mendix-agentic repository; the ticket skills (`now`, `finish`, `ticket` and `.claude/lib`) sit at the repository root and read `planning/`, and they run from there (wording changed at Gate 1, see Notes)
- [x] Ticket ids continue from the highest issued; every existing ticket keeps its id
- [x] The old folder's (`studio-pro-box`) `CLAUDE.md` says it is an archive of the box-era research and points at the new home; the box pages and `spikes/` stay there with their history
- [x] The project memory and the repository's own `CLAUDE.md` point at the new home
- [x] `now` and `ticket validate` run clean in the new place

## Notes

**Gate 1 (2026-11-03, `planning/reviews/spb-108-gate-1.html`), approved with all four recommended
answers:** (1) the ticket skills sit at the repository root's `.claude/` and read `planning/`,
because Claude finds skills at the top of the folder a session opens; (2) the research-app scripts
(`tools/`) moved too, to `planning/tools/`, with `run-app.ps1`'s helpers copied from the archive's
`spikes/spb-015/common.ps1` to `planning/tools/ui-automation.ps1`; (3) files were copied fresh, so
the archive's git history is the only copy of SPB-001 to SPB-096; (4) only `research-notes.md/.html`
moved, and `2-agent-tools.html` stays in the archive, linked from the notes.

**Evidence.**
- Criterion 1: mendix-agentic `9f5bc48` adds `planning/` (PLAN.md, tickets, reviews, research notes,
  style.css, tools) and `.claude/skills/{now,finish,ticket}` + `.claude/lib/tickets.js` (ROOT is
  `../../planning`). The archive's `3bb29bf` removes them there. From mendix-agentic's root:
  `ticket.js validate` → `OK — 27 tickets, no problems.`; `now.js` shows SPB-108 in progress;
  `finish.js SPB-108` prints the close-out review.
- Criterion 2: `planning/tickets/.next-id` is `123`, the same as the source; 27 ticket files, ids
  unchanged; the fresh review confirmed the next new ticket is SPB-124.
- Criterion 3: the archive's `CLAUDE.md` (3bb29bf and the follow-up) opens with "This folder is an
  archive" and the path of the new home; the box pages, `style.css`, `spikes/` and `box/` stay.
  The box pages link to the research notes in the new home; `2-agent-tools.html` has a note that
  its `tools/` scripts moved.
- Criterion 4: memory `project-goal-agentic-mendix-suite.md` copied to
  `~/.claude/projects/C--Users-Josh-code-JoshNorris-Titan-mendix-agentic/memory/` with its
  `MEMORY.md`, and the archive's memory updated to say the plan moved; mendix-agentic's new
  `CLAUDE.md` describes `planning/` and the archive.
- Criterion 5: as for criterion 1.
- **Fresh-context review** (subagent, no session context) of both commits: nothing breaking;
  copies byte-exact apart from the intended edits; encodings intact; all four `.ps1` files parse.
  Seven Low findings, fixed in the follow-up commits: this ticket's criterion wording and empty
  Notes; `2-agent-tools.html` citing `tools/` that left (note added); `stub-mcp.json` pointing at
  the old folder (repointed); `docs/starter-decisions.md` naming studio-pro-box as the local-page
  Gate 1 project (now "the suite's own plan"); `CLAUDE.md` implying the old tickets are files in
  the archive (reworded); `finish.js`/`ticket.js` printing paths without `planning/` (fixed).
  Not fixed: archived spike scripts (`spikes/spb-063/popups.ps1`, `spikes/spb-068/rerun.sh`) still
  call `tools\...` in the archive; the archive's `CLAUDE.md` says to point them at `planning\tools\`.
  An empty, untracked `reviews/` folder is left in the archive because Windows holds it open.
- Plugin files still cite tickets as "studio-pro-box SPB-0xx" in comments; the ids are still right,
  and changing them would need a plugin release for no behaviour change, so they stay.

