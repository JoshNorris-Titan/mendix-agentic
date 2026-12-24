---
id: SPB-257
title: Prove and support Studio Pro 11.12.3 to 11.12.5 and 11.12.7 to 11.12.9
type: story
status: in-progress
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

- [ ] All six have a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it.
- [ ] Every failure is fixed, or is a named limit with what to do instead.
- [ ] `tested-limits.md` says which patch each behaviour changed in.
- [ ] Released, with 11.12.2 and 11.12.6 re-run on the released code.

## Notes

- 11.12.5: documents are saved automatically after Maia edits, a likely point for the saving change.
- 11.12.7: the connection's handling changed (Mendix says to reconnect Claude Code after updating) and large commits no longer lose metadata.
- 11.12.3: development servlets now need a sign-in, and the runtime's admin password header changed. Check anything that talks to a running app.
- 11.12.9: Git 2.56.0 and a newer Java 21.
- In the files, all eight 11.12 patches have the same tool names and document types (`planning/reviews/spb-253-prep/findings.md`). Look for differences in behaviour, not in what is offered.
