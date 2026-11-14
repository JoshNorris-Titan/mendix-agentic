---
id: SPB-266
title: "The new Gate 1: one page with the summary, a true-to-life design of the changed part, and the questions, rebuilt until approved"
type: story
status: done
priority: P1
epic: SPB-265
estimate: L
assignee: josh
labels: [workflow]
depends_on: []
requested_by: 
---

# SPB-266 — The new Gate 1: one page with the summary, a true-to-life design of the changed part, and the questions, rebuilt until approved

## Context

Child of SPB-265; Josh's decisions are in SPB-265 Notes. Gate 1 always a local page; design-research level asked in one chat line when not named (1 design what Josh describes; 2 three or four options; 3 two-four agents, six-eight designs; 4 five-seven agents, ten-fifteen designs); design only for user-visible changes, of only the part that changes with a slim edge of context, built from the app's compiled theme and the exact markup Mendix renders per widget, realistic data, working clicks; per-design pick + comment and per-question comment, one Copy answers; regenerate with the described design only and only open questions (plus new sub-questions); 'auto-approve' captured at approval.

## Acceptance criteria

- [x] Gate 1 is always a local page, `work/gate-1/<TICKET>.html`, built by `skills/gate-1-understand/scripts/build-gate1-page.mjs` from `work/gate-1/<TICKET>.json`. It holds the summary, the design or designs, and the open questions. Each question has its recommended answer preselected, "Not sure, ticket it" and its own comment box. Each design has a pick and notes. There is one Copy answers button, and the text is selected for Ctrl+C when the clipboard is refused.
- [x] Designs are built from the app's compiled theme and the documented Mendix markup (`reference/widget-markup.md`). Each design sits in its own sandboxed frame. Tabs, group boxes, popups and combo boxes work, proved by browser tests.
- [x] Design levels 1–4 are in the gate-1 skill, asked in one line with a recommendation when Josh doesn't name one. Levels 3 and 4 run `workflows/design-options.js`: 2–4 agents for 6–8 designs, and 5–7 agents for 10–15. Directions that come back empty can be redrawn with `rerun`/`firstId`. The old design-options comparison page is removed.
- [x] Each round's page carries only the chosen design and the questions still open. A recorded approval is refused while anything is still open.
- [x] Approval is recorded in the JSON as `"approval": {"answer": "approved"|"approved-auto-approve", "round", "at"}`, the shape Gate 2 (SPB-267) reads. Any other shape is refused.
- [x] Every user-supplied string is escaped in the page and the frame scripts. Ids are plain and unique; text is one line. Bad input gives a `failed` line, not a stack trace.
- [x] Tests pass on main after the merge: suite 492/492, none skipped (531 on the branch, which still held the mirror tests that SPB-267 removed); starter 7/7.
- [x] Ships in suite 2.0.0 (released 2026-11-13, commit 91d34e5, tag mendix-agentic--v2.0.0; release notes reviewed by a fresh agent, corrections in 7c494b2).

## Notes

**Evidence (2026-11-13, orchestrator).**
- Branch `worktree-agent-a495927d06aabc190`: commits 83238b7, c90bfe7 (review fixes, saved after an agent stall), 7b13e4d (stall cause: the browser-test helper left Chromium open, so `node --test` hung; it now closes first, with 60 s timeouts) and 860f56e (last fix round). Merged to main with --no-ff, no conflicts.
- Review history:
  - High review: 10 findings, fixed. Mutation run: 0 of 16 mutations survive, where 10 had before.
  - Medium re-review: rerun id clash (high), design frames unsandboxed (medium), the approval answer check (medium) and 4 low findings. All fixed in 860f56e.
  - I re-ran the reviewer's probes (scratchpad `review-266b/probe.mjs`). Prototype-name and array answers, a bad date, a future round, a numeric id, a multi-line question, `designs` given as an object, a null design and an id with a space are each refused with a `failed` line. The hostile page builds with no raw `<!--` and with `sandbox="allow-scripts"` on the frames.
- Evidence pages, PNGs and `click-checks.json` are in `planning/reviews/spb-266-evidence/`.
- Live proof on a real ticket is SPB-275. Follow-ups: SPB-276 (input-lock scan), SPB-277 (default design level), SPB-278 (gallery/filter markup).
