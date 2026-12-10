---
id: SPB-107
title: Open Studio Pro when the session needs it, not at session start
type: story
status: done
priority: P2
epic: 
estimate: M
assignee: josh
labels: [suite, launch]
depends_on: []
requested_by: josh
---

# SPB-107 — Open Studio Pro when the session needs it, not at session start

## Context

Today every new session in a suite workspace opens the app in Studio Pro straight away when it isn't answering (hooks/open-on-start.mjs: the SessionStart hook runs the launcher's dry run, and its --wake twin wakes the session to run open-on-start.mjs --launch in the background). Many sessions never touch the model (planning, Gate 1, docs, version control questions), so the launch costs minutes, RAM and the input lock for nothing. Josh asked (2026-12-10) that a session open Studio Pro only when having it open would be useful. Prep only; work starts when Josh says so.

## Acceptance criteria

- [x] A new session no longer launches Studio Pro by itself at start; it only learns whether the app is open (quick check, no dry run, no wake-up)
- [x] The session opens the app (same locked background launch) at the first point the work needs it: a model read or write, running the app, or a model-backed answer — and not for planning, Gate 1 without model reads, docs or git
- [x] When the app is needed it starts as early as that is known (e.g. once Gate 1 is approved on a model ticket), so the few-minute launch overlaps other work
- [x] Hands-off runs unchanged (kickoff still opens it); resumed sessions behave the same as new ones
- [x] open-on-start tests, open-studio-pro SKILL.md, core.md, README and research notes updated; suite released (version bump, CHANGELOG, `release` branch moved)

## Notes

Prep (2026-12-10), from reading the code:

- Today: `hooks/hooks.json` SessionStart runs `open-on-start.mjs` (ping `mcp-ping.mjs`, dry run `open-studio-pro.ps1 -WhatIf`, then tells the session to launch) and `open-on-start.mjs --wake` (asyncRewake: wakes the session before Josh types). `launch.onSessionStart` (an off switch) was removed in 2.4.0.
- Likely shape: keep the hook but make it say only "app is open / app is closed; when the work needs it, run `<launch command>` in the background"; drop `--wake`; add a core.md rule naming what counts as needing it. Keep `--launch` (lock, input lock, log) as is.
- Open question for Gate 1: how "useful" is decided — the session's judgement from a core rule, or also a hook nudge (e.g. when it searches for the mendix tools and finds none, or before the first `mendix` tool call)?
- Open question: should a project be able to keep the old open-at-start behaviour (a setting), or is on-demand for everyone?

Gate 1 approved 2026-12-10 with the recommended answers (`planning/reviews/spb-107-gate-1.html`): a rule plus a safety net; start as soon as it is clear the work touches the app (Gate 1 model reads included); no per-project setting, on demand everywhere.

Build (2026-12-10):
- Probe (Claude Code 2.1.341, `claude -p` with a hook settings file and a dead `mendix` HTTP server): a `PostToolUse` hook on `ToolSearch` fired for query "mendix" (`{"matches":[],"query":"mendix",...}`) and the session repeated the marker word its `additionalContext` asked for. `ReadMcpResourceTool` wasn't in the session at all (no server offers resources), so it can't carry the safety net.
- `open-on-start.mjs`: SessionStart (startup|resume|clear|compact) only pings; closed app → `say.closed` (the launch command, for later); live lock → `say.already`. No dry run, no `--wake`. New `--need` (PostToolUse on `^ToolSearch$`): a mendix search with no `mcp__mendix__` match while the app is closed → `say.needed` as additionalContext. `--launch` unchanged.
- core.md: new rule "Open Studio Pro only when the work needs it" (4,994 characters, under the 5,000 limit).
- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs` → 688 tests, 682 pass, 0 fail, 6 skipped (`planning/reviews/spb-107-evidence/node-test-full.txt`).
- On a real workspace (spb-072-proof, app closed): session start printed the "isn't open … Don't open it yet" message (`proof-session-start.txt`), `--need` printed the PostToolUse JSON (`proof-need.json`), both exit 0, no launch started.

Review (fresh subagent, no session context), round 1: no bugs in the lock, launch or hands-off paths; findings fixed: (1) "isn't open" claimed when the ping only failed → messages now say "isn't answering" and give the open-and-loading case its own line; (2) core rule pointed at a command that may not be in context → falls back to `/open-studio-pro`; (3) an echoed query read as a found tool → stripped for non-`matches` replies; (4) only "mendix" queries caught → tool names too (`MENDIX_QUERY`); (5) tests added for each. (6, `--workspace` note dropped from core.md for the size limit) left as is. Round 2: 2 and 4 resolved, 1/3/5 partly; no new bugs. Its readability point on 1 fixed (one line per case); the remaining edge cases of 3 can only cause a false report, never a launch over an open app (the launcher refuses).

Evidence per criterion:
1. `proof-session-start.txt` (spb-072-proof, app closed): message only, exit 0, no launch; hooks.json has one synchronous SessionStart entry and no `--wake` (test "registered on every session start…").
2. and 3. Rule in core.md ("Open Studio Pro only when the work needs it … as soon as that is clear") and in the session-start message (names a Gate 1 that reads the model and an approved plan); safety net `--need` proven by the 2.1.341 ToolSearch probe and `proof-need.json`. These are behaviour the session follows from the rule: not yet watched in a live project session.
4. Hands-off: `skipReason` unchanged, test "says nothing … in a hands-off run" covers start and `--need`; resumed/cleared/compacted sessions get the same message (test "the app closed at session start", all four sources).
5. Released 2.26.0: commit 2535aa4, `git ls-remote origin refs/heads/release` = 2535aa4 = `mendix-agentic--v2.26.0^{commit}`. Full suite: `node-test-full.txt` 688/682 pass/0 fail; after fixes `node-test-full-review-fixes.txt` 680 pass, 2 fail (phase-exit timing tests, machine under load, 704 s run), both pass alone (`rerun-timing-tests.txt`, 34/34); round 2 affected files `node-test-affected-round2.txt` 80/81, the one failure (revive close-step, input-lock.test.mjs, untouched code) passes alone (`rerun-revive-test.txt`, 18/18).

Close-out (2026-12-10): watching the rule in a live project session (criteria 2 and 3) split out as SPB-111. No open ticket invalidated or deferred; no decision records exist.
