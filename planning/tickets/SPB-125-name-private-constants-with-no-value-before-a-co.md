---
id: SPB-125
title: Name private constants with no value before a commit
type: story
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-125 — Name private constants with no value before a commit

## Context

From SPB-050 (planning/reviews/SPB-050-evidence/06, 07, 08, 09): Studio Pro's commit check flags 'private constant values that require a value to be entered' as errors, while mx check and check-all.mjs report 0, so the commit is refused with 'the app has errors' though the error check looked clean. The suite could find these (Settings$PrivateValue slots with no value) and name them before a commit.

## Acceptance criteria

- [x] Before a commit, the suite names any private constant with no value in the active configuration, with how to fix it
- [x] Tested on a fixture; the version-control skill says so

## Notes

Evidence (2026-12-21): planning/reviews/SPB-125-evidence/ (notes.txt indexes 01-26). Commits 71027ff5, 05f7ad3d, daa066db, merged to main. lib/private-constants.mjs, wired into vc.mjs commit and pull's local commit, lib/direct-vc.mjs and commit.mjs --via studio-pro; refuses on the Commit window route (11.12, 11.15), notes only on 11.17 vc_commit (unproven whether it refuses over errors). Studio Pro's DPAPI entropy (4D 58 0D) found from its own DLL; live on spb-072-proof 11.17.0 a value entered through Studio Pro reads ok and Studio Pro's check-errors agrees (19-). Studio Pro writes the value only at close. Tests private-constants.test.mjs (20) on fixtures; version-control SKILL.md says so. Three no-context reviews (round 1: null entropy would refuse every real value; round 2: spelling/active-configuration/11.17 cases), all fixed; I re-ran the reviewer's judge probe on the final code. Would refuse on box 2 until values are entered: Ameristar Orion X, Talon Scheduler (none stored), WebCoQuote (stored by another machine). A dummy value is left for Core.CONST_TestAccountPassword on spb-072-proof (box 2), and its App.mpr is modified unstaged. Released in mendix-agentic 2.41.0 / mendix-starter 2.3.7 (527b2b29, 2026-12-21).
