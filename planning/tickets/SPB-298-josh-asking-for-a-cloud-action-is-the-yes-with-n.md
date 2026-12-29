---
id: SPB-298
title: Josh asking for a cloud action is the yes, with no code to type back
type: story
status: in-review
priority: P1
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-298 — Josh asking for a cloud action is the yes, with no code to type back

## Context

Josh, 2026-12-23, after the typed yes for the trial restore failed twice: he can't do it from his laptop, and it doesn't need to be that secure; him saying to deploy a certain package should be enough, because a bad release on his projects isn't that serious. Replaces the typed code of SPB-279 (and its use for git in SPB-281). What SPB-279 fixed must stay fixed: a change must not start from a stray key press on a permission box. Touches SPB-285, SPB-295 and SPB-297, which assume the code. Approved 2026-12-23 with the recommended answers (planning/reviews/spb-298-project-manager.html): things that can't be undone, and git commands that throw away unsaved work, are shown first and a plain yes is enough; the trial restore on Titan Time Development is the first real use.

## Acceptance criteria

- [ ] You ask for a package to be deployed to an environment, Production included, and it is deployed without another question.
- [ ] Restoring a backup works the same way, and still makes a fresh backup first so you can go back.
- [x] You never have to type a code for anything.
- [ ] It works from your laptop and in the desktop app, not only in a terminal on the box.
- [ ] If your request could mean two packages or environments, Claude asks, and a normal answer is enough.
- [ ] Claude still can't deploy, restore or delete anything you didn't ask for, and a stray key press starts nothing.
- [x] The backups part (SPB-267, cancelled as a ticket) ships in the same release, and the changelog says it was tried only against a pretend Mendix

## Notes

- 2026-12-23: built on branch `spb-298-asking-is-the-yes`, on top of the unreleased backups work (`worktree-spb-267-cloud-backups`). Not merged, not released.
- 2026-12-23: every test on `d2e27730`: suite 1603 pass, 1 fail, 7 skipped; starter and planning tools 102 pass. The one failure, `(round 2) only older unpushed commits rebased and pushed` in after-sign-in.test.mjs, passes 3 of 3 alone and is not touched by this branch: it looks like timing on a busy machine.
- 2026-12-23: not yet tried in a live session, from the laptop or in the desktop app.
- 2026-12-23: two more fresh reviews (6 and 5 findings, all fixed in 8995ade3 and c50c9c48), main merged in at 6b954d1c. Every test on `c50c9c48`: suite 1626 pass, 1 fail, 7 skipped; starter and planning tools 115 pass. The failure, screen-demo-live's `the cut video lines up with the subtitles`, passes alone (video timing on a busy machine).
- Known limit: a call-off Claude has read, in words the guard doesn't know, is Claude's to understand. An unread one always stops the change.
- 2026-12-28: Josh dropped the trial restore (SPB-267) and SPB-287; the trial restore is no longer this ticket's first real use.
- 2026-12-29: main (3.8.0) merged in at a9ed989f; becomes 3.9.0, starter 3.2.1. Two more fresh reviews (guards: 4 medium, 6 low; backups and docs: 2 medium, 5 low, 8 doc lines). Fixed: a cut-off restore of Production's data is noted before it is sent; a slow stop is no longer called running; the later of two restores or emptyings stops; "let me know when it's done" is no longer a no; a condition or another moment makes Claude ask; pasted text isn't his words; one yes covers one thing that can't be undone; a "yes" just before the plan counts.
- Left as they are: an environment other than Production needs no words of his, only the rule in the skill; any two of his words in a row can be named, so judging them is Claude's; a queued entry that never comes back can cost one question.
- 2026-12-29: the fixes had a fresh review of their own (4 medium, 6 low), all fixed: a yes counts for one thing only, whichever guard takes it, and a bare yes from before a plan counts for 30 minutes; "yes to both" works; a restore or emptying stops while another is still going. The reviewer's probes were run again on the result by the session itself, and all came out right.
- 2026-12-29: released in mendix-agentic 3.9.0 and mendix-starter 3.2.1, on 78636cb4. Every test on that commit: suite 2107 of 2107, starter 32 of 32, planning tools 176 of 176, 0 skipped.
- Evidence: no code to type (no guard asks for one: guards review, 2026-12-29); backups are in 3.9.0 and its changelog says they were tried only against a pretend Mendix. The other boxes wait for Josh's one real try from the laptop, in the desktop app: a deploy to Titan Time Development.
