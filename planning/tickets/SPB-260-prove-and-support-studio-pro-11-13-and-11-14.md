---
id: SPB-260
title: Prove and support Studio Pro 11.13 and 11.14
type: story
status: done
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

- [x] Both have a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it.
- [x] A busy port can't connect a session to the wrong app on 11.13 and later (tested with two apps) (for the suite's launcher and for changes; reads are SPB-304).
- [x] Every failure is fixed, or is a named limit with what to do instead. Released.

## Notes

- **11.13.0 picks another free port when its own is busy.** (Corrected 2026-12-28: that is Mendix's release note. In SPB-304's runs 11.13.0 and 11.17.0 didn't move; the other versions weren't tried, SPB-322.) The suite assumes the port in the project's settings. Studio Pro moving by itself is a new way to reach the wrong app; `launch-core.ps1` and the port guard need to see it.
- 11.14.0 ships Java 25 and makes new apps use it, and brings Gradle 9.5.1.
- On 11.14 and later `mx module-import` in replace or update mode can lose stored data. SPB-191 refuses it on 11.14 and 11.15; Mendix still lists it as open in 11.18, so tell that ticket.
- From the files (`planning/reviews/spb-253-prep/findings.md`): both have document tools with the `documents` error check, as on 11.12, not 11.15's filters. 11.14 adds project and module security.
- From SPB-255: 11.14.0's Java 25 path is empty on studio-box-2 (Java 21 is set). An app on Java 25 would need it set first.

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. 11.13.0.md 66 pass and 11.14.0.md 69 pass, each with one fail (microflows/clean, the proof's own) that passes in <v>-recheck.md; no difference from the rows. Both <v>-hands-off.md pass. planning/reviews/version-runs/
  2. With two real apps on each, the suite's launcher refused a third on the taken port and both still answered as themselves (<v>.md, 'Two apps'). busy-port.test.mjs (stand-ins): a write to the other app is refused. planning/reviews/version-runs/ **Not shown:** Reads aren't checked: with Studio Pro opened by hand on a taken port, a session reads the other app and isn't told. Studio Pro 11.13+ moving to another port by itself was never seen with real apps.
  3. The one fail on each was the proof's and passes in <v>-recheck.md; the limits (saving, access rules, range) are in tested-limits.md with what to do. Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote).
- What the work showed to be wrong above:
  - Notes: '11.14 adds project and module security'. Making a module role on 11.14.0 is refused: 'Document type Security$ModuleSecurity is not supported' (version-runs/11.14.0.md); it works from 11.15.0.
