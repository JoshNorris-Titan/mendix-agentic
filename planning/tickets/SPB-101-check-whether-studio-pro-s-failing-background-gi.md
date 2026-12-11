---
id: SPB-101
title: "Check whether Studio Pro's failing background git fetch causes the module hang"
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-101 — Check whether Studio Pro's failing background git fetch causes the module hang

## Context

Open lead from SPB-042 (2026-12-10): both stalls came near Studio Pro's failing automatic git fetch (exit 128 about every 3 minutes, as SPB-101 measured from Studio Pro's git log; the throwaway's bare remote has no refs/notes/mx_metadata): one ~2 min after the 00:19:31 fetch, one 16 s after the 00:36:48 one. Push mx_metadata notes to spb-throwaway-remote.git and re-run repro-module-hang.mjs burst rounds.

## Acceptance criteria

- [x] The throwaway's bare remote gets `refs/notes/mx_metadata`, and Studio Pro's automatic fetches succeed (from its git log)
- [x] `repro-module-hang.mjs` burst rounds are re-run with and without the notes, and the stalls counted
- [x] The verdict is written in research-notes and scripts.md, and the 15 s gap kept or dropped on it

## Notes

- Evidence (criterion 1): `planning/reviews/SPB-101-evidence/round2-fetches-rerun.txt` (planning/tools/fetch-log.mjs over Studio Pro 11.12.6's git log): without the notes every automatic fetch failed, exit 128 "couldn't find remote ref refs/notes/mx_metadata" (2 of 2, 5 of 5); with them 9 of 9 ok.
- Evidence (criterion 2): `module-hang-throwaway-*.json`: 24 burst rounds with the notes, no stall; 28 without, 1 stall (round 20, a module create 2 s after a module delete, 97 s after the last fetch ended). `round2-tests.txt` (fetch-log tests).
- Evidence (criterion 3): commit fa65551: with SPB-042's 2 of 8, 3 of 36 against 0 of 24, about 0.21 by chance, so not shown either way; no stall began during a fetch; the 15 s gap stays. `planning/research-notes.md:138`, scripts.md:292. Reviewer G: verdict supported (Fisher p=0.209). CHANGELOG 2.27.0. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Follow-up spike with the automatic fetch switched off: SPB-127.
