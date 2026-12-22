---
id: SPB-254
title: "One table of Studio Pro version facts that all the suite's code reads"
type: story
status: backlog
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

The suite decides what to do per version in at least nine places (listed in SPB-253), and they disagree about versions nobody
has tested. Adding 12 versions to nine lists by hand would leave mistakes. One table makes adding a version one edit.

## Acceptance criteria

- [ ] One file in `plugins/mendix-agentic/lib/` has a row per proven version: kind of connection, error-check shape, whether writes save themselves, side by side, access-rule changes, microflow position and range forms, commit and push route, hands-off, and where the evidence is.
- [ ] Every place listed in SPB-253 reads it, in both the Node and the PowerShell scripts. A test fails if a version number is compared anywhere else in live code.
- [ ] On 11.12.2, 11.12.6, 11.15.0 and 11.17.0 every answer is the same as in 2.42.0 (a test holds the old answers).
- [ ] A version with no row is handled one way everywhere: the connection's own tool list picks the kind of connection, every other fact is "unknown", and unknown takes the careful route. No "this version and later" rule remains.
- [ ] Session start says once, in one line, when a project's version has no row.
- [ ] Both plugins' tests pass, a fresh no-context review is settled, and it ships as a release.

## Notes

- **One behaviour does change:** 11.18 loses direct commit and push until SPB-258 proves it. It falls back to `vc.mjs`. No onboarded project on studio-box-2 is on 11.18; check Brookfield and DataConnect, which aren't on this machine.
- Settle at Gate 1: whether a patch release with no row (11.17.1) borrows its nearest proven patch's facts with a warning, or stays careful. Recommended: stay careful, since 11.12.2 and 11.12.6 differ in saving and access rules.
- Build-suffix versions (`11.12.6.12345`) must match their row.
- From SPB-191 (2026-12-22): one more place, `UPDATE_FROM` ("11.17.0") in `marketplace-update/scripts/core.mjs`. 11.12.7 and 11.16 may also do it, by Mendix's release notes; untested.
