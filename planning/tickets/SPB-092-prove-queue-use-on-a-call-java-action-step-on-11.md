---
id: SPB-092
title: Prove queue-use on a Call Java Action step on 11.15.0
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [11.15]
depends_on: []
requested_by: 
---

# SPB-092 — Prove queue-use on a Call Java Action step on 11.15.0

## Context

Split from SPB-053 (2026-12-10), which proved it on 11.12.6. Run planning/tools/prove-queue-commands.mjs on ameristar-proof (11.15.0) with a Nothing-returning Java action (probe-queue-return-types.mjs makes one; pass --java-action): queue-use with retry, queue-off, delete queue, mx check 0 errors after each.

## Acceptance criteria

- [x] `prove-queue-commands.mjs` runs on the 11.15.0 proof copy with a Nothing-returning Java action: queue-use with retry, queue-off and delete queue each pass with `mx check` at 0 errors after
- [x] tested-limits' 11.15.0 row says only what was observed; released

## Notes

- Evidence (criterion 1): `planning/reviews/SPB-092-evidence/queue-commands-ameristar-1115-proof.log`: "PASS jobs.mjs queue-use Main.ZZ051_JaCaller --call Main.ZZ053_JA_Void ... exponential retry, 5 tries | The app contains: 0 errors", fixed retry 3 tries 0 errors, queue-off PASS (and a second queue-off refused "isn't on a queue"), "PASS jobs.mjs delete queue", "cleaned up: The app contains: 0 errors", "ALL PASS". The Java action came from `queue-return-types-ameristar-1115-proof.log` ("create Java action ZZ053_JA_Void (returns Nothing) ... 0 errors"); a queued Boolean microflow gave CE7033 as expected. The first run stopped when studio-box crashed (`queue-commands-ameristar-1115-proof-run1-machine-crash.log`).
- Evidence (criterion 2): `round2-tested-limits-row.txt`: queue-use refused a String-returning Java action before writing, so CE7038 was not observed on 11.15.0 and the row now says so (reviewer F's item). Commits 60ae6b9, a84d53f. Reviewer F: met. CHANGELOG 2.27.0 Docs. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
