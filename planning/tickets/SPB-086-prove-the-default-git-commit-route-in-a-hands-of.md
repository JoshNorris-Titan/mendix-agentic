---
id: SPB-086
title: Prove the default git commit route in a hands-off run on 11.17.0
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-086 — Prove the default git commit route in a hands-off run on 11.17.0

## Context

From the 2.24.0 changelog review (2026-12-09): SPB-076 proved 11.17.0 hands-off with commitVia studio-pro only; PROVEN_VERSIONS now unlocks the default git route too. Run one hands-off ticket on the 11.17 proof copy with commitVia git, or make config refuse git on 11.17 until proven. Until then the 2.24.0 notes tell 11.17 projects to use studio-pro.

## Acceptance criteria

- [x] A hands-off run on the 11.17 proof copy with `autonomous.commitVia: "git"` goes from plan to a pushed ticket branch with no Josh step
- [x] The commit carries commit.mjs's line and the local bare remote has the branch at the same sha
- [x] Gates 4 and 5 green, `mx check` 0 errors; Studio Pro 11.17 reopens the branch
- [x] Decision recorded: the git route stays allowed on 11.17.0 (no config refusal); the 2.25.0 notes drop the advice to use studio-pro

## Notes

2026-12-10 (autonomous session wave 1):
- Run AOX-1186: "run done: ticket/AOX-1186 pushed at bedf4bfc93"; remote refs/heads/ticket/AOX-1186 at bedf4bfc93; no mx_metadata note (expected on the git route). Evidence: planning/reviews/spb-086-evidence/ (git-proof.txt and the run log).
- No code change. Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
