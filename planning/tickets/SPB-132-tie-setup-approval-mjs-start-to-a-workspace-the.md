---
id: SPB-132
title: Tie setup-approval.mjs start to a workspace the starter is still setting up
type: story
status: done
priority: P2
epic: 
estimate: S
assignee: josh
labels: [suite, starter, approvals]
depends_on: []
requested_by: 
---

# SPB-132 — Tie setup-approval.mjs start to a workspace the starter is still setting up

## Context

From the 2.28.0 changelog review (2026-12-11): setup-approval.mjs start succeeds in any workspace that has a work/setup.md file and no ticket work yet (approvals.mjs:270-287), opening every model-service write (model.mjs and the scripts built on it, convert.mjs) for 24 hours. Nothing else ties it to a starter setup in progress — e.g. a starter-made workspace that kept its ledger and has no ticket records yet. Tie it to the starter's own state (the ledger showing setup not finished, or a marker scaffold-workspace writes and the final pass removes).

## Acceptance criteria

- [x] `start` refuses in a workspace whose setup is finished or wasn't made by the starter, with a test for each
- [x] The starter's resume and final pass still renew it (tests)
- [x] CHANGELOG says what changed
## Notes

**Close-out (2026-12-18)**
- CHANGELOG: mendix-agentic 2.39.0 ("Setup approval" and "What a project must do") and mendix-starter 2.3.6 (step 5.4 `begin`, dependency `^2.39.0`), released as 2c24e59c (tags mendix-agentic--v2.39.0, mendix-starter--v2.3.6; release branch moved).

- Criterion 1 (met): `planning/reviews/SPB-132-evidence/round3-setup-approval-tests.txt`, 20/20 pass, including "start refuses outside a new app's setup: no ledger, a hands-off run, ticket work, after end", "a finished workspace with its state gone, or a copy of one: start refuses and begin can't reopen it", "a file copy of a workspace mid-setup carries the mark, but it doesn't count in the copy's folder" and "evidently new rules out a shallow clone, an orphan branch, an amended first commit, GIT_DIR, and a repo inside another". `round3-probe.txt` (the reviewer's probe, re-run by the orchestrator): begin and start are refused with no repo, history over 24 h, an orphan branch, an amended root, a shallow or full clone of an old repo, a nested repo, GIT_DIR set, a file copy, a year-old mark, another app's mark, after end, and for `begin --josh` with CLAUDECODE set (even empty).
- Criterion 2 (met): `round3-setup-approval-tests.txt` "a new workspace: begin, start, a resume and the final pass renew, end removes the mark and leaves a ledger start refuses"; `round3-starter-tests.txt` 17/17, including "only scaffold-workspace begins a setup; a resume and the final pass renew with start alone, and end leaves a ledger start refuses".
- Criterion 3 (not met yet): neither `plugins/mendix-agentic/CHANGELOG.md` nor `plugins/mendix-starter/CHANGELOG.md` has an entry for this on main (latest is 2.38.0). It is a release item for 2.39.0: the entry must say an older starter with the new suite needs the starter updated together, and the starter's dependency (`plugins/mendix-starter/.claude-plugin/plugin.json:13`, still `^2.28.0`) must move to `^2.39.0`.
- Whole suite: `round3-suite-tests.txt`, 1039 pass, 0 fail, 6 skipped, exit 0.
- Commits: 7cd9649b (begin marker), 8741c34c (review round 1: begin only in an evidently new workspace, begin --josh, 3-day legacy grace), 7c48183c (review round 2: begin at scaffold-workspace step 5.4 keyed by workspace folder, 30-day mark, stricter "evidently new"). Merged to main as 71937c03. (51be3018 and 4dd0cf88 from 2026-11-05 carry an older SPB-132 id and are not this ticket.)
- Review: 3 rounds. Round 1 found begin then start reopened the approval in a clone (high), no age cap on the older-record fallback, no resume path on another machine, begin overwrote other markers, doc and test gaps; fixed. Round 2: criterion 1 met with holes (shallow clone, orphan branch, amended root, GIT_* env, a mark that never expired, a CLAUDECODE='' bypass); fixed in round 3. The orchestrator re-ran `round3-probe.txt` (round cap): everything flagged is refused.
- Known limits: a workspace whose approval ended, whose state folder was then deleted, and which has no commits yet can be begun again ("ended, state deleted, no commits" in `round3-probe.txt`); documented in `docs/starter-decisions.md:169`. Josh's own way through for a setup really under way elsewhere is `setup-approval.mjs begin --josh` from his own terminal.
