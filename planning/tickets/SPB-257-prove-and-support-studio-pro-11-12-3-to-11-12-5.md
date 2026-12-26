---
id: SPB-257
title: Prove and support Studio Pro 11.12.3 to 11.12.5 and 11.12.7 to 11.12.9
type: story
status: done
priority: P2
epic: SPB-253
estimate: L
assignee: josh
labels: [versions]
depends_on: [SPB-256]
requested_by: 
---

# SPB-257 — Prove and support Studio Pro 11.12.3 to 11.12.5 and 11.12.7 to 11.12.9

## Context

Six patches of the long-term release that Titan Time, WebCoQuote and Purchasing are on. Somewhere between 11.12.2 and 11.12.6
writes began saving themselves and access-rule changes began to work; these runs find where.

## Acceptance criteria

- [x] All six have a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it.
- [x] Every failure is fixed, or is a named limit with what to do instead.
- [x] `tested-limits.md` says which patch each behaviour changed in.
- [x] Released, with 11.12.2 and 11.12.6 re-run on the released code.

## Notes

- 11.12.5: documents are saved automatically after Maia edits, a likely point for the saving change.
- 11.12.7: the connection's handling changed (Mendix says to reconnect Claude Code after updating) and large commits no longer lose metadata.
- 11.12.3: development servlets now need a sign-in, and the runtime's admin password header changed. Check anything that talks to a running app.
- 11.12.9: Git 2.56.0 and a newer Java 21.
- In the files, all eight 11.12 patches have the same tool names and document types (`planning/reviews/spb-253-prep/findings.md`). Look for differences in behaviour, not in what is offered.

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. prove-version on all six: 78 checks each. .5, .7, .8, .9: 70 pass, 0 fail. .3 and .4 had one fail (microflows/clean), passed in <v>-recheck.md. Nothing differs from the table's rows. Hands-off passes on all six (<v>-hands-off.md). planning/reviews/version-runs/
  2. The only fails were microflows/clean on .3 and .4: the proof read the app before saving it; fixed, 11 pass, 0 fail in <v>-recheck.md. What Studio Pro refuses there (access rules on .3, for one) is in tested-limits.md. planning/reviews/version-runs/
  3. tested-limits.md, 'Where 11.12 changed': from 11.12.4 access rules change in place and a retrieve's range can be set; from 11.12.5 a write saves itself; 11.12.3 is as 11.12.2. The runs' facts agree. planning/reviews/version-runs/
  4. Released at a6cee84f. Whole runs on that code: 11.12.6 70 pass, 0 fail, 8 not possible; 11.12.2 67 pass, 0 fail, 11 not possible. planning/reviews/version-runs/11.12.6-final.md, 11.12.2-final.md
