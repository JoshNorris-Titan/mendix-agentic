---
id: SPB-243
title: Let version-control commit, pull and push when the server has moved on
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, git, webcoquote]
depends_on: []
requested_by: 
---


# SPB-243 — Let version-control commit, pull and push when the server has moved on

## Context

Josh, 2026-11-06, in a WebCoQuote session: "go ahead and commit my current changes, pull in the ones I'm behind on
and push it all". The branch had one uncommitted change locally and two of Mike's commits on the Team Server. Suite
1.21.0's `version-control` (SPB-240) refused: `vc.mjs commit` refuses while the server is ahead, `vc.mjs pull` refuses
when both sides have commits, and `sp-merge.ps1`'s pull cancels Studio Pro's Rebase/Merge window. All three were
deliberate in SPB-240 ("combining is Josh's call"). Josh asked: "can you add to the version control functionality so
this works?" Without it, every time a teammate pushes first, Josh has to do the whole round in Studio Pro himself.

## Acceptance criteria

- [ ] Gate 1 approved (`planning/reviews/spb-243-gate-1.html`)
- [ ] When Josh asks to commit, pull and push and the server has moved on, the suite combines his work with the server's the way the Gate 1 answers say, and ends with the branch level with the server
- [ ] The combine choice (rebase or merge) is named in the Yes/No box before anything happens
- [ ] A conflict is handled the way the Gate 1 answers say, and leaves the checkout as described
- [ ] guard-vc still refuses anything Josh's latest message doesn't ask for; destructive git stays refused
- [ ] Proven on a proof copy of the throwaway app with commits on both sides: no conflict, and a conflict
- [ ] Suite release (version, CHANGELOG, SKILL.md, README/core.md where they describe it); plugin tests pass
- [ ] Fresh-context review run and its findings dealt with
- [ ] Josh approves the evidence page

## Notes
