---
id: SPB-254
title: "One table of Studio Pro version facts that all the suite's code reads"
type: story
status: done
priority: P2
epic: SPB-253
estimate: L
assignee: josh
labels: [versions]
depends_on: [SPB-191]
requested_by: 
---

# SPB-254 — One table of Studio Pro version facts that all the suite's code reads

## Context

The suite decides what to do per version in eleven decisions across ten files (listed in `planning/reviews/spb-253-prep/findings.md`, section 6), and they disagree about versions nobody
has tested. Adding 12 versions to each list by hand would leave mistakes. One table makes adding a version one edit.

## Acceptance criteria

- [x] One file in `plugins/mendix-agentic/lib/` has a row per proven version: kind of connection, error-check shape, whether writes save themselves, side by side, access-rule changes, microflow position and range forms, commit and push route, hands-off, and where the evidence is.
- [x] Every place listed there reads it, in both the Node and the PowerShell scripts. A test fails if a version number is compared anywhere else in live code.
- [x] On 11.12.2, 11.12.6, 11.15.0 and 11.17.0 every answer is the same as in 2.42.0 (a test holds the old answers).
- [x] A version with no row is handled one way everywhere: the connection's own tool list picks the kind of connection, every other fact is "unknown", and unknown takes the careful route. No "this version and later" rule remains.
- [x] Session start says once, in one line, when a project's version has no row.
- [x] Both plugins' tests pass, a fresh no-context review is settled, and it ships as a release.

## Notes

- **One behaviour does change:** 11.18 loses direct commit and push until SPB-258 proves it. It falls back to `vc.mjs`. No onboarded project on studio-box-2 is on 11.18; check Brookfield and DataConnect, which aren't on this machine.
- Settle at Gate 1: whether a patch release with no row (11.17.1) borrows its nearest proven patch's facts with a warning, or stays careful. Recommended: stay careful, since 11.12.2 and 11.12.6 differ in saving and access rules.
- Build-suffix versions (`11.12.6.12345`) must match their row.
- From SPB-191 (2026-12-22): one more place, `UPDATE_FROM` ("11.17.0") in `marketplace-update/scripts/core.mjs`. 11.12.7 and 11.16 may also do it, by Mendix's release notes; untested.
- **Prep, 2026-12-22:** `planning/reviews/spb-253-prep/findings.md` has the full list and the suite's answer for each version at 2.44.0 (`answers.mjs` prints it again), which is the starting table and the "nothing changed" test.
- Module update (`UPDATE_FROM`, new in 2.43.0) is one more "and later" rule, so 11.17.1 and 11.18.0 would lose it too until proven.
- `style-reach.mjs` warns about unsaved work on 11.12.6, which saves itself. The table corrects that, so it's the one answer that changes on a proven version.
- **Project Manager's page approved by Josh, 2026-12-22** ("go with your recs"), `planning/reviews/spb-254-gate-1.html`: an unproven version stays careful until that exact version is proven; direct commit and module update are turned off on 11.17.1 and 11.18.0 until proven; built now, as the next release.

**Evidence, 2026-12-22** (branch `spb-254-version-table`)
- One file: `plugins/mendix-agentic/lib/studio-pro-versions.mjs`, four rows, each with its evidence; `studio-pro-versions.test.mjs` checks every row has every fact.
- Every place reads it: the eleven decisions plus module update. The same test scans both plugins' live Node and PowerShell and finds no version number deciding anything outside the table. The two `planning/tools` proof scripts that decided by version read it too; that folder isn't scanned. Known gap: parts of a version held in arbitrarily named variables would get past the scan.
- Same answers: the shared functions run from 3.1.0 and from the branch on all 16 versions gave identical lines for 11.12.2, 11.12.6, 11.15.0 and 11.17.0 (compared with 3.1.0, the newest release, whose answers matched 2.44.0's at 3.0.1; 2.42.0 itself wasn't run). The one change is style-reach's wrong warning on 11.12.6. The microflow builder is covered by its own tests.
- No row: tried live on 11.16.0 and 11.17.1 (`planning/reviews/spb-254-evidence/`): direct commit refused, access rule changes given as Josh's steps, `access-rules check` clean, `mf-build` refuses on 11.16.0 with nothing written and builds the script on 11.17.1 (not sent). 11.16.0's first error check answered "taking longer than usual"; the next was clean.
- Session start: one line, seen in both live runs and in the test.
- Reviews: two fresh, no-context. The first found `access-rules check` always failing on a version with no row, three out-of-date tests and stale "and later" texts; the second found no bugs and four wrong sentences. All fixed.
- Tests on the released code: 1,381 passed, 0 failed, 7 skipped (suite without the recordings, starter, `planning/tools`), and `screen-demo-live` 27 passed (run on the branch before the last wording fixes; no screen-demo file changed). **Released as 3.2.0**, `release` = tag = `8db00d01`.
