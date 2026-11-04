---
id: SPB-103
title: Port the review and proof additions into the suite
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-103 — Port the review and proof additions into the suite

## Context

Josh chose to port these practices from Titan Time and WebCoQuote into the suite. Approved on `reviews/spb-098-sort.html` (SPB-098, 2026-11-03); the ids are that page's. Where each practice lives today is in SPB-098's Notes and the project files named there.
Each lands as suite behaviour; anything a project may want differently becomes a project setting (SPB-099).

## Acceptance criteria

- [x] r1 The reviewer also reviews changed code, theme, docs and deployment files, and skips that when none changed
- [x] r2 The review flags files that shouldn't ship, and agent settings inside the checkout
- [x] r3 The review produces a deploy checklist where every item names who does it and where, with "none" written out
- [x] r4 After the build, Claude recommends a review level and waits for Josh to pick it
- [x] r5 The reviewer reads the ticket itself and says up front when the change deserves a deeper level
- [x] r6 After a security change, the review confirms existing anonymous access is still there
- [x] r7 The review covers only what this ticket changed, worked out from history
- [x] p1 For a Mendix Cloud project, proof on cloud dev after the deploy, gathered into one evidence file (a project setting turns it on)
- [x] p2 A passing test counts only once it has been shown able to fail
- [x] p3 Lint keeps a register of turned-off rules and accepted findings, each with its reason
- [x] Each is shown working on the throwaway app or a proof copy, with the evidence in Notes

## Notes


Gate 1 approved 2026-11-03 (reviews/spb-103-gate-1.html), with the recommendations: Josh picks the review level only when driving the session, a hands-off run picks it and records why; p1 is shown here off and on, with the live cloud proof ticketed for the first real Titan Time ticket that deploys; one ticket, one release.

**Built (2026-11-03), mendix-agentic 1.2.0, not yet released.** Branch `spb-103-review-and-proof` in the mendix-agentic repo, commits 19a34dc (the change), f64e4e1, ccc8d96, 12f8015 (fixes). Local only: not merged, tagged or pushed. 98/98 tests pass (`node --test plugins/mendix-agentic/test/*.test.mjs plugins/mendix-starter/test/*.test.mjs`, 30 new), three repeat runs clean. Two fresh-context reviews ran: on 19a34dc (16 findings) and on f64e4e1 (8 findings); all 24 were real or partly real and all were fixed; the second reviewer saw one unnamed test fail once in 98 and pass on two reruns, which I could not reproduce in three full runs. New: `anon-access.mjs`, `lint-register.mjs`, `cloud-dev-proof` skill, `cloud-read.mjs wait`, `run-unit-tests.mjs --expect-red`, shared `lib/bson.mjs`; `git merge-base` allowed by the git guard. Docs: README, CHANGELOG, `docs/starter-decisions.md`, `studio-pro-authoring/reference/scripts.md`; research notes updated.

Readings where the ticket was a blueprint: r1's "deployment files" means deploy and pipeline config (`.github/`, Dockerfile); Mendix's `deployment/` folder is build output and is a hygiene finding. Gate 5 now runs for changes with no model document (styling, Java action code), since r1 reviews exactly those. Settings follow the SPB-099 list: `review.pickLevel`, `lint.register`, `cloud.proofOnDev`, plus `cloud.environments.dev` (default `Development`), whose shape SPB-109 should confirm.

Evidence (files in `reviews/spb-103-evidence/`):
- **r4** Headless `claude -p --plugin-dir <branch suite>` in SPB Starter (proof branch, since deleted), told the PRF-103 build was done: it recommended level 4 from what was built (a constant: risk surface) against the plan's level 1, named angles, and waited (`r4-gate4-finish.txt`).
- **r1 r2 r3 r5 r7** Same copy, Gate 5 at level 1 on a planted change: the reviewer's report has a TICKET line from the ticket file, says level 1 is too low and recommends 2, lists commit f493241 "SPB-999" as NOT THIS TICKET'S (base ae77a84), reviews `themesource/core/web/main.scss:4-6` line by line (BLOCKER: hard-coded internal host and token), flags `main/.claude/` as a stray and the untracked model files as needing to ship, and ends with a DEPLOY list naming who and where (`review-gate5-level1.txt`).
- **r6** Can't be staged on 11.12.6 (the connection can't edit security; the model service writes only for an approved hands-off ticket). Proven on Titan Time's real history in the tt-proof copy, every first-parent commit compared with its parent (`--base c^ --to c`): 756 commits scanned, 15 removed anonymous grants (84 in all), file `r6-tt-history-scan.txt`. Several are deliberate (the anonymous role renamed, the Customer role removed, OIDC switched off, "clearing out lint warnings with anonymous access"); others carry messages like "bugfixes", "export fix" and "Fixing issue", which is the silent loss the check is for. With the earlier keying, 22 were flagged; the 7 false alarms (a widget moved, `System.User` as an entity) are gone. Examples: `25959982` (2026-10-01, "bugfixes") removed `Main.Anonymous` from `SUB_GetAttchmentDocmentslist`, `SUB_ShowAttachmentDocument`, `SUB_downladAttachment`; `40ec2642` ("Style changes", a widget moved into a new container) correctly reports nothing lost after the move fix. Plus 13 unit tests.
- **p1** Off: SPB Starter has no `cloud.proofOnDev`, and Gate 7 skips the step without a line (instruction; no session reached Gate 7). On: `cloud-read.mjs wait` against a localhost stand-in waits through an old build and a restart, accepts a later build containing the commit, ignores build numbers, retries a failed read, refuses a non-local stand-in (`p1-cloud-wait-tests.txt`). No Mendix Cloud token on this account, so no live read: SPB-117.
- **p2** SPB Starter, app run through `run-app.ps1`: baseline 23/23 (`p2-1`); `SUB_Migration_HasRun` inverted over the connection, app restarted: `--expect-red UT_SUB_Migration_HasRun_TrueAfterMarkApplied` printed NOT RED, a real blind test (filed SPB-118) (`p2-2`); `--expect-red UT_SUB_Migration_HasRun_FalseForUnknownName` printed SHOWN RED, exit 0 (`p2-3`); flow restored (file byte-identical to the commit per git), restarted, 23/23 (`p2-4`).
- **p3** tt-proof, register built from Titan Time's lint README with QUAL004 left out: UNRECORDED (`p3-1`); real `mxcli lint` built a fast-mode catalog, 1143 issues, 0 access-rule findings: BLIND RUN, exit 1 (`p3-2`, `p3-lint-head-fast.txt`); after `REFRESH CATALOG FULL`: 1306 issues, 163 access-rule findings, 26 accepted by the register, the rest listed, exit 3 (`p3-3`, `p3-lint-head-full.txt`).

Discovered work filed: SPB-117 (live cloud proof), SPB-118 (blind starter test). Worth Josh's eye on Titan Time itself: the history scan's removals of anonymous access (see r6).

Josh approved on `reviews/spb-103-evidence.html` (2026-11-03): release it; ticket a check of Titan Time's recent anonymous-access removals (SPB-119).

**Released 2026-11-03:** mendix-agentic 1.2.0, `main`, `release` and tag `mendix-agentic--v1.2.0` all at 1299acf on GitHub (`git ls-remote` confirmed); 98/98 tests before the merge. The starter's dependency `^1.1.0` takes it. Brookfield and Ameristar hear about it at session start and stay on 1.1.0 until upgraded.
