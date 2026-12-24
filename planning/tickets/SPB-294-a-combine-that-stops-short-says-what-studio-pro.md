---
id: SPB-294
title: A combine that stops short says what Studio Pro did, at once
type: bug
status: backlog
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions, vc]
depends_on: []
requested_by: 
---

# SPB-294 — A combine that stops short says what Studio Pro did, at once

## Context

Found by SPB-256's repeated runs on 11.12.6 (2026-12-23), evidence in planning/reviews/spb-256-evidence/clash/. Three ways vc.mjs commit-and-combine stops short, each told late or wrongly. (1) Studio Pro cleans its git store every 10th commit (mendix.commits-since-gc); when 'Rebase complete' shows while that runs, pressing 'Push without testing' closes the window and nothing is pushed: Finish-Combine then waits its 300 s and says the rebase didn't finish. (2) 'Warning: The commit has been made, but updating the app has failed. You can retry updating it by using either Pull or Update': not recognised, the same 300 s and the same wrong words, and the box stays open. (3) 'Question: The following documents contain unsaved changes ... continue?' in place of the Commit window: 90 s, then none of Commit, Warning. In all three the work is safe: committed here and not pushed, or not committed.

## Acceptance criteria

- [ ] When "Rebase complete" closes after "Push without testing" and the server doesn't have the work, vc.mjs finds out within seconds and pushes it, or says that it is combined here and not pushed.
- [ ] Studio Pro's "updating the app has failed" warning is recognised: vc.mjs says that the commit is here, that nothing was combined or pushed, and what to run next, and leaves no box open.
- [ ] The unsaved-changes question before a commit is recognised and named, and nothing is committed.
- [ ] `prove-version.mjs 11.12.6 --parts clash` passes with `mendix.commits-since-gc` at 9 and at 2, three times each, and its entry in `EXPLAINED` (`prove-version/core.mjs`) is gone. Released.

## Notes
