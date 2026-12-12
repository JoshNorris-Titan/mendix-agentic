---
id: SPB-153
title: "Commit and push on 11.17 by calling Studio Pro's connection directly — checks move into the hook"
type: story
status: done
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

- [x] On 11.17 and later, in the main session of a session Josh drives, the handler hook lets `vc_commit` and `vc_push` through when vc.mjs's checks pass (message, branch Josh names, agent files, branch on the server, server reachable, server not ahead, something to push, sign-in box), and denies with the reason otherwise.
- [x] On 11.12 and 11.15, in a hands-off run, and for a subagent, both stay denied; any other `vc_*` handler stays denied.
- [x] After each call the suite reports from git: a commit made or not (and Studio Pro's note), a push level with the server or not, and a timeout as "may still land, never again".
- [x] Tests cover each check and the hooks; the plugin's full suite passes.
- [x] Proven live on an 11.17 copy: a direct commit and push land on its server with Studio Pro's note, and a server-ahead push is denied.
- [x] The rule (core.md, the floor in settings.mjs) and the docs (version-control, studio-pro-authoring, the 11.17 reference) say the new route.
- [x] A fresh no-context review of the diff, its findings dealt with; released as a plugin version with `release` moved.

## Notes

**Evidence (2026-12-11)**, all in `planning/reviews/SPB-153-evidence/`:
- Route and checks: `lib/direct-vc.mjs` (checkBefore / checkAfter), `hooks/guard-handlers.mjs` (lets vc_commit / vc_push through on 11.17+ after the checks; denies on 11.12/11.15, hands-off, subagent; other vc_* denied), `hooks/after-vc.mjs` (PostToolUse and PostToolUseFailure). Josh's-message reading moved to `lib/vc-words.mjs` (guard-vc's tests pass unchanged).
- Tests: `test/direct-vc.test.mjs`, 14 tests (each check, the version gate, hands-off and subagent, the branch Josh names, the sign-in box, after-reports incl. timeout, the review fixes). Full plugin suite: `full-suite.txt`.
- Live, SPB-072's Ameristar 11.17.0 copy (port 7800, local bare server), through the real hooks around the real calls (`prove-direct-vc.mjs`): `live-proof.txt` (round 1) and `live-proof-round2.txt` (after the review fixes). Each round: a model change, then a guarded vc_commit ("Committed successfully.", 28.5 s / 23.1 s) reported "committed … Studio Pro note: yes"; a guarded vc_push ("Push succeeded.") reported "level with the checkout"; git confirms HEAD = server with the mx_metadata note; a push with nothing to push denied; a commit after another clone pushed denied ("server has 1 commit(s) … use vc.mjs"), nothing sent.
- Docs: core.md, the settings.mjs floor rule, version-control SKILL.md, studio-pro-authoring SKILL.md, microflows.md, studio-pro-11.17.md, tested-limits.md, research-notes.md (+ html regenerated).
- Review: a fresh no-context subagent found no important bugs and three nits, all fixed. (1) after-push checked the server branch by local name instead of the upstream; it now uses the upstream, tested with "fix" tracking origin/ticket/ABC-1. (2) The commit and push shared one state note; there is now one per handler. (3) STEP lookup accepted inherited names like "constructor"; it now uses Object.hasOwn.
- Tests: full plugin suite 837 tests, 831 pass, 0 fail, 6 skipped (`full-suite.txt`).
- Released: mendix-agentic 2.32.0, tag `mendix-agentic--v2.32.0` at f43fbc9; `git ls-remote origin refs/heads/release` = f43fbc948f5c67d3d6839d5cd8ea205622e32bcf, the tag's commit.
- Seen: vc_commit takes 23–28 s on the Ameristar copy, close to the connection's 30 s limit; a timeout is reported as "may still land, never again".
