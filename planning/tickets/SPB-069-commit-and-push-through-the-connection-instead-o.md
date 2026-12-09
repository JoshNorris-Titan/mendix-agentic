---
id: SPB-069
title: "Commit and push through the connection instead of clicking Studio Pro's Commit window"
type: story
status: in-review
priority: P1
epic: SPB-066
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-069 — Commit and push through the connection instead of clicking Studio Pro's Commit window

## Context

vc_commit and vc_push over the connection commit silently with Studio Pro's mx_metadata note and push (proven on the 11.17 copy 2026-12-09), so sp-commit.ps1 and sp-merge's commit and push steps can go on 11.15 and 11.17. Pull, merge, abort, conclude and revert have no connection route and stay.

## Acceptance criteria

- [x] On 11.17, commit.mjs --via studio-pro and vc.mjs commit, commit -Local and push go through `vc_commit` / `vc_push`, with no Studio Pro window touched (11.15 moved out: see Notes and SPB-074)
- [x] Each is confirmed by git: the remote branch matches and the commit has its mx_metadata note
- [x] Behind the remote, the pull and combine still go through Studio Pro's window; 11.12 still uses sp-commit.ps1
- [x] Claude calling `vc_*` directly is still refused; guard tests cover it
- [x] Proven on `throwaway-1117` and tried on an 11.15 copy, pushing only to local bare remotes

## Notes

### Evidence (2026-12-09)

**Change.** New `lib/vc-connection.mjs`: `open(port)` gives `commit`, `push`, `changes` through `vc_commit` / `vc_push` / `read_file /version-control/changes.json`, or null. It is null unless Studio Pro's handshake names 11.17 or later (`provenVersion`) and the handlers are listed. `vc.mjs`: commit (not behind) and pull's commit-locally use it; push uses it when the server hasn't moved (the handler starts a pull flow otherwise); a combine stays in sp-merge.ps1. `commit.mjs --via studio-pro` uses it, else sp-commit.ps1. A connection commit that times out is reported as "may still land; never commit again", not "nothing committed". `guard-handlers` still denies `vc_*` to Claude; its message now points at vc.mjs.

**11.17, live sessions** (`claude -p` with `--plugin-dir`, workspace on the throwaway-1117 copy, remote `spb-throwaway-1117-remote.git`):
- Commit: the session ran the version-control skill; vc.mjs printed "COMMIT AND PUSH on main through Studio Pro's connection, no window … committed and pushed through Studio Pro's connection (Committed successfully. Push succeeded.) … committed 0bab6ce74f on main; pushed; Studio Pro note: yes". Remote log: `0bab6ce SPB-069 probe: commit over the connection`.
- Push: after a local `vc_commit` (9.9 s, `[ahead 1]`), the session ran vc.mjs push: "PUSH 1 commit(s) on main to the server through Studio Pro's connection … pushed through Studio Pro's connection (Push succeeded.)"; then `## main...origin/main`.

**11.15, tried and moved out** (fresh clone `C:/Users/Josh/Mendix/spb-069-proof/ameristar` of the Ameristar proof, own bare remote `ameristar-remote.git`, app `ameristar-1115-vc`): the session's vc.mjs commit stopped with "Studio Pro's commit over its connection didn't finish (Request timed out)" and made no commit; a direct `vc_commit` timed out at 30.4 s. Studio Pro was showing "Please enter the username and password for the version control server." Once that was cancelled the direct commit landed (`f83db8d`, note present), and a queued second attempt then showed "There are no changes to commit." So on 11.15 the connection's commit can sit behind a sign-in box. The Gate 1 answer named 11.15 and 11.17; this moves 11.15 to SPB-074 and keeps it on Studio Pro's window, which already handles that box.

**Not run live here:** `commit.mjs` (hands-off runs on 11.17 stay unproven, as planned) and pull's commit-locally through the connection; both are in code and covered by the tests below, and the Ameristar 11.17 end-to-end run (SPB-072) exercises commit and push again.

**Tests.** New `test/vc-connection.test.mjs` (7 pass): version gate, stand-in 11.17 server committing and pushing, null on 11.15 / 11.12 / no handlers / nothing listening, Studio Pro's refusal passed through, and the callers' fallbacks. Guard denials: `hooks.test.mjs:204-215`, `settings.test.mjs:261-262`. Whole suite: 604 pass, 1 fail, the pre-existing input-lock listing check for SPB-063's `probe-background.ps1`.

