---
id: SPB-153
title: "Commit and push on 11.17 by calling Studio Pro's connection directly — checks move into the hook"
type: story
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [version-control, 11.17]
depends_on: []
requested_by: 
---

# SPB-153 — Commit and push on 11.17 by calling Studio Pro's connection directly — checks move into the hook

## Context

Josh asked (2026-12-11) that on Studio Pro 11.17 Claude commit and push the app by calling the connection's own commit and push (vc_commit, vc_push) instead of going through the suite's version-control script (vc.mjs). Today the handler hook denies those calls outright and vc.mjs makes them after its checks. Pull, combine, switch and new branch have no connection call and stay on vc.mjs.

## Acceptance criteria

Gate 1 approved 2026-12-11 with the recommended answers: the server ahead stops the direct call and points at vc.mjs; hands-off runs keep commit.mjs; 11.17 and later only. Page: `planning/reviews/spb-153-gate-1.html`.

- [ ] On 11.17 and later, in the main session of a session Josh drives, the handler hook lets `vc_commit` and `vc_push` through when vc.mjs's checks pass (message, branch Josh names, agent files, branch on the server, server reachable, server not ahead, something to push, sign-in box), and denies with the reason otherwise.
- [ ] On 11.12 and 11.15, in a hands-off run, and for a subagent, both stay denied; any other `vc_*` handler stays denied.
- [ ] After each call the suite reports from git: a commit made or not (and Studio Pro's note), a push level with the server or not, and a timeout as "may still land, never again".
- [ ] Tests cover each check and the hooks; the plugin's full suite passes.
- [ ] Proven live on an 11.17 copy: a direct commit and push land on its server with Studio Pro's note, and a server-ahead push is denied.
- [ ] The rule (core.md, the floor in settings.mjs) and the docs (version-control, studio-pro-authoring, the 11.17 reference) say the new route.
- [ ] A fresh no-context review of the diff, its findings dealt with; released as a plugin version with `release` moved.

## Notes
