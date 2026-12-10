---
id: SPB-074
title: "Studio Pro's version-control sign-in box — detect it before a connection commit, and the connection route on 11.15"
type: spike
status: done
priority: P3
epic: SPB-066
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-074 — Commit and push through the connection on Studio Pro 11.15 — the sign-in box

## Context

SPB-069 found that on 11.15 the connection's own commit asks for version-control credentials in a sign-in box inside Studio Pro, even for a local bare remote, and waits there. The connection gives up after 30 s; the commit lands only once the box is answered, and a second attempt queues behind it. So 11.15 keeps Studio Pro's Commit window (sp-merge.ps1, sp-commit.ps1) and the connection route starts at 11.17. Trigger to pick this up: a project on 11.15 wants commits without the window. Question: does the box appear on a real team server with saved credentials, and can the suite detect it before committing?

## Acceptance criteria

- [x] Before a commit or push through Studio Pro's connection (vc.mjs and commit.mjs), a read-only check looks for Studio Pro's version-control Sign In box and refuses with "answer Studio Pro's sign-in box first" when it is showing.
- [x] Unit tests cover present, absent and a failed look (a failed look warns and goes ahead).
- [x] Proven on Studio Pro 11.17: the absent case for real; the present case on recorded stand-in windows.
- [x] The 11.15 retry is ticketed (SPB-079), not done here (Josh, 2026-12-09: the real Ameristar checkout was open in 11.15).


## Notes

**From SPB-072 (2026-12-09):** 11.17 shows the same box. On studio-box's new Windows user, Studio Pro asked for version-control credentials for a `file://` bare remote; `vc_commit` timed out behind it twice (and the first `mendix_app` run with it), and the commit landed the moment the box was answered (placeholder login, Keep me signed in: Yes). After that the push went through. So the box looks like a once-per-Windows-user prompt, not an 11.15 limit: the SPB-069 11.15 trial may simply have been its first time. Worth doing: before `vc_commit`, look for a `Sign In` window in Studio Pro (UI Automation, read-only) and refuse with "answer Studio Pro's sign-in box first" instead of timing out; then retry 11.15 with the box answered once.

**Close-out evidence (2026-12-09, autonomous session).** Commits 39b18ae and b580415, merged to main and released in 2.24.0. Released in 2.24.0 (tag `mendix-agentic--v2.24.0`, commit `95b9b92`; `release` moved to `95b9b92`, checked with `git ls-remote`).
- (1) `lib/sign-in-box.ps1` / `.mjs` (read-only UI Automation), called from `lib/vc-connection.mjs` before every `vc_commit` and `vc_push`; vc.mjs and commit.mjs pass the .mpr. A box raised by the commit itself can't be seen beforehand; it is named after the timeout (docs say so).
- (2) `test/sign-in-box.test.mjs`, `test/vc-connection.test.mjs`; full suite on main 644 tests, 638 pass, 0 fail, 6 skipped.
- (3) `planning/reviews/spb-074-evidence/`: probe-absent-11.17.txt (11.17 proof copy open, absent), probe-present-stand-in.txt; the real box couldn't be shown again (sign-in is saved per Windows user), ticketed as SPB-080.
- No-context review: no blocking bugs; its eight findings fixed in b580415 (docs wording, signIn === true, push-timeout wording, CLI usage, tested-limits and research notes).
