---
id: SPB-300
title: "Commit with no window on 11.15 and 11.16: test what it does with errors, then turn it on"
type: task
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-300 — Commit with no window on 11.15 and 11.16: test what it does with errors, then turn it on

## Context

On 11.15.0, 11.16.0 and 11.16.1 the suite commits and pushes through Studio Pro's Commit window, which needs the screen. On 2026-12-25 its commit with no window (`vc_commit`, `vc_push`) worked on the test app of all three (`sharing/direct` in `planning/tools/prove-version.mjs`). The rows in `lib/studio-pro-versions.mjs` stay `directCommit: false` because the Commit window refuses an app with errors, and nobody has tested whether `vc_commit` does. Ameristar and Talon Scheduler are on 11.15.0. The same question is open on 11.17.0 to 11.18.0, where the direct route is already used.

If this isn't done, those versions keep needing an unlocked, connected screen to commit, and 11.17 and later may commit an app with errors.

## Acceptance criteria

- [ ] It is known, on 11.15.0, 11.16.x and 11.17 or later, whether a commit with no window refuses an app with errors, and what it says
- [ ] If it doesn't refuse, the suite checks for errors itself before such a commit, on every version that uses it
- [ ] A commit and a push with no window finish within the connection's 30 s on a copy of a real 11.15.0 app (it took 28.5 s on the Ameristar 11.17 copy)
- [ ] Claude's own commit and push pass on the three versions (`sharing/route`), and their rows and the docs that name the versions say so

## Notes
- **2026-12-25: 11.18.0's `vc_commit` doesn't refuse an app with errors.** On a copy of Talon Scheduler it committed and pushed with a CE0098 in the app (`planning/reviews/spb-258-evidence/real-project/07b-convert-save-commit.txt`, commit 806520e in the copy). So the second criterion applies to 11.18 at least, where the route is on today. The comments in `lib/direct-vc.mjs` and `lib/private-constants.mjs` (`NOTE_ONLY`) still call it unproven.
