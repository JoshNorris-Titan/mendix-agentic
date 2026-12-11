---
id: SPB-045
title: "Prove restructure's self-undo on 11.15 (Ameristar proof copy)"
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-045 — Prove restructure's self-undo on 11.15 (Ameristar proof copy)

## Context

Found closing SPB-041 (2026-11-18): apply's self-undo (2.15.0) and its refusals were proven on the throwaway (11.12.6) only. scripts.md says 'Not yet run on 11.15'. Run prove-restructure.mjs cases rollback-wrong-replacement, refuse-already-broken and checked-clean on ameristar-proof, one case per Studio Pro session because of SPB-042. Check that check-all's 11.15 error format (Check ID, filters) is read as ERRORS there.

## Acceptance criteria

- [x] `prove-restructure.mjs` case rollback-wrong-replacement passes on the 11.15.0 Ameristar proof copy (apply undoes itself after a wrong replacement)
- [x] Case refuse-already-broken passes there
- [x] Case checked-clean passes there
- [x] check-all's 11.15 error format (with `Check ID`) is read as ERRORS
- [x] `scripts.md` no longer says it is unproven on 11.15; released

## Notes

- Proof copy: C:\Users\Josh\Mendix\spb-1115-proof with a local bare remote (apps.json \`ameristar-1115-proof\`), Studio Pro 11.15.0, one case per Studio Pro session. Commits 01c53b4 (and review round 0377cd3).
- Evidence (criterion 1): `planning/reviews/SPB-045-evidence/run-rollback-wrong-replacement.log` ends "PASS rollback-wrong-replacement ... ALL PASS"; `ameristar-1115-proof-rollback-wrong-replacement.json` has version 11.15.0, outcome "rolled-back".
- Evidence (criterion 2): `run-refuse-already-broken.log` "PASS refuse-already-broken ... ALL PASS", outcome "refused". Its first run hung on a module create (`run-refuse-already-broken-run1-module-create-hang.log`: "POST /model/units ... aborted due to timeout"); re-run in a fresh Studio Pro session passed.
- Evidence (criterion 3): `run-checked-clean.log` "PASS checked-clean ... ALL PASS", outcome "clean"; refusals of delete Atlas_Core, delete System and rename module all "refused".
- Evidence (criterion 4): the rollback JSON's "why" is "not clean after the change: ... ERRORS 1 Microflows$Microflow:ZZ_RB.ACT_Caller (Check ID 2) - [error] The selected microflow 'ZZ_RA.EN_NotAFlow' no longer exists", so the 11.15 format was read as errors and the change rolled back.
- Evidence (criterion 5): `plugins/mendix-agentic/skills/studio-pro-authoring/reference/scripts.md:266` "Undoing itself proven on 11.12.6 and 11.15.0 (SPB-041; SPB-045 ...)"; CHANGELOG 2.27.0 Docs. Reviewer F: met. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- The 11.15 module-create hang in run 1 is SPB-042's hang; pacing the prove script's module calls is in SPB-128.
