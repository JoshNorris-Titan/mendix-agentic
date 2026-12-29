---
id: SPB-262
title: Prove each new Studio Pro release as it comes out
type: task
status: done
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: [SPB-258]
requested_by: 
---

# SPB-262 — Prove each new Studio Pro release as it comes out

## Context

Mendix ships a release about every month plus patches, so "the newest version" moves. Without a routine, this goal is out of
date within weeks of being met.

## Acceptance criteria

- [x] One command lists Mendix's releases from 11.12.2 up and names those with no row in the table.
- [x] The `now` skill mentions a missing release in one line, without slowing down or failing when offline.
- [x] A written recipe takes a new release from install to a table row and a suite release: install, make the test app, prove, fix, release.
- [x] The recipe has been followed once, on a real new release or by redoing 11.17.1 from nothing (redone on 11.17.1; the install and release steps on a real new release are SPB-313).
- [x] The README, `tested-limits.md` and `planning/research-notes.md` state the supported versions and match the table.

## Notes

- Next long-term release after 11.18: 11.24, June 2027. 12.0 is due the same month and is outside this epic: file its own ticket when it is out.
- A new release is a ticket, not an automatic install.

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. new-releases.mjs listed 16 releases from 11.12.2 to 11.18.0 and named the 12 that had no row then. planning/reviews/spb-262-evidence/list.txt
  2. One WARN line from now, also offline with an old answer, none when never read; it added 11 to 135 ms. planning/reviews/spb-262-evidence/now.txt; tests in planning/tools/new-releases.test.mjs
  3. planning/new-studio-pro-release.md, steps 0 to 7: ticket, install, test app, compare, prove, fix, row, release.
  4. Followed on 11.17.1 with its row taken out: new test app, smoke test, compare, both proofs, row back in; last whole run 75 pass, 0 fail. planning/reviews/spb-262-evidence/notes.md **Not shown:** Not from nothing: the silent install wasn't redone (only download, signature, mx --help), nor the release (step 7) or opening and closing a ticket; 11.17.1's entries in the scripts, tests and docs were there already.
  5. README.md, tested-limits.md and research-notes.md each say 11.12.2 to 11.18.0, 16 releases, as the 16 rows do; tested-limits' columns agree with the rows of lib/studio-pro-versions.mjs.
- What the work showed to be wrong above:
  - Not in the ticket but in planning/research-notes.md line 36: 'Not shown yet: that commit on 11.15.0, 11.16.0 and 11.16.1'. It was shown on 2026-12-25 (version-runs, sharing/direct).
