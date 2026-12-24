---
id: SPB-260
title: Prove and support Studio Pro 11.13 and 11.14
type: story
status: in-progress
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: [SPB-256]
requested_by: 
---

# SPB-260 — Prove and support Studio Pro 11.13 and 11.14

## Context

Two monthly releases with no later patches. Included because Josh asked for every version. They go last because no project
here is on them.

## Acceptance criteria

- [ ] Both have a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it.
- [ ] A busy port can't connect a session to the wrong app on 11.13 and later (tested with two apps).
- [ ] Every failure is fixed, or is a named limit with what to do instead. Released.

## Notes

- **11.13.0 picks another free port when its own is busy.** The suite assumes the port in the project's settings. Studio Pro moving by itself is a new way to reach the wrong app; `launch-core.ps1` and the port guard need to see it.
- 11.14.0 ships Java 25 and makes new apps use it, and brings Gradle 9.5.1.
- On 11.14 and later `mx module-import` in replace or update mode can lose stored data. SPB-191 refuses it on 11.14 and 11.15; Mendix still lists it as open in 11.18, so tell that ticket.
- From the files (`planning/reviews/spb-253-prep/findings.md`): both have document tools with the `documents` error check, as on 11.12, not 11.15's filters. 11.14 adds project and module security.
- From SPB-255: 11.14.0's Java 25 path is empty on studio-box-2 (Java 21 is set). An app on Java 25 would need it set first.
