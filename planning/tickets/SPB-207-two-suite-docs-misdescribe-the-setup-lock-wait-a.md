---
id: SPB-207
title: Two suite docs misdescribe the setup lock wait and a re-tier wording
type: bug
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-207 — Two suite docs misdescribe the setup lock wait and a re-tier wording

## Context

From the 2.35.0 release-notes review (2026-12-17). autonomous/SKILL.md says a killed setup's lock makes the next setup wait 30 s; setup-ids.mjs lockMachine takes over a lock older than a minute at once and waits up to 30 s only for a younger one. gate-5-prove/SKILL.md and unit-gate.mjs's comment say 'moved up a tier: logic' isn't read as a re-tier; it is refused (it matches the 'tier: logic' pattern). The 2.35.0 changelog was corrected on main; these docs ship with the next release.

## Acceptance criteria

- [x] autonomous/SKILL.md describes the lock takeover as setup-ids.mjs does it
- [x] gate-5-prove/SKILL.md and the unit-gate.mjs comment no longer list 'moved up a tier: logic' as unread, and a test shows it refuses
- [x] Shipped in the next suite release with a changelog line
- [x] The doc tests fail on the old wording (SPB-207-evidence/old-docs-fail.txt)

## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0): AC1 — autonomous/SKILL.md says a running setup keeps its lock fresh, so a lock over a minute old is almost always a killed setup's and is taken over at once (exception: one step over a minute), and only a younger one is waited for up to 30 s; a behaviour test runs lockMachine with the real stale limit. AC2 — gate-5-prove/SKILL.md and unit-gate.mjs no longer list "moved up a tier: logic" as unread; `test/unit-gate.test.mjs` shows it refuses and that each doc's unread example really is unread. AC3 — 2.36.0 CHANGELOG, Hands-off runs, "Docs (SPB-207)". Review: three rounds.
