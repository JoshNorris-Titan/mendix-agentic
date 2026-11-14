---
id: SPB-285
title: "Upgrade adds a release's new git rules only on a second run — re-run from the newly installed copy"
type: task
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, upgrade]
depends_on: []
requested_by: 
---

# SPB-285 — Upgrade adds a release's new git rules only on a second run — re-run from the newly installed copy

## Context

Found in SPB-283 (2026-11-13). The upgrade adds missing git deny rules from the copy of upgrade.mjs that runs, which is the old release's copy; a release that adds new rules only lands them on a second run after /reload-plugins. 2.1.0's notes tell projects to run the upgrade twice, and session start flags missing rules, so it's covered, but it's friction.

## Acceptance criteria

- [ ] After updating the install, the upgrade runs the deny-rule step from the newly installed release's copy (or otherwise lands the new release's rules in the same run), with a test.
- [ ] The upgrade docs no longer tell projects to run it twice.

## Notes
- 2026-11-14: still applies after SPB-286 (rules are ask rules now; 2.2.0 also needed two runs).
