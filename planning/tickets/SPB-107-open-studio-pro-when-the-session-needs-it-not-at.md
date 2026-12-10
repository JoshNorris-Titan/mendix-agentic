---
id: SPB-107
title: Open Studio Pro when the session needs it, not at session start
type: story
status: in-progress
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

- [ ] A new session no longer launches Studio Pro by itself at start; it only learns whether the app is open (quick check, no dry run, no wake-up)
- [ ] The session opens the app (same locked background launch) at the first point the work needs it: a model read or write, running the app, or a model-backed answer — and not for planning, Gate 1 without model reads, docs or git
- [ ] When the app is needed it starts as early as that is known (e.g. once Gate 1 is approved on a model ticket), so the few-minute launch overlaps other work
- [ ] Hands-off runs unchanged (kickoff still opens it); resumed sessions behave the same as new ones
- [ ] open-on-start tests, open-studio-pro SKILL.md, core.md, README and research notes updated; suite released (version bump, CHANGELOG, `release` branch moved)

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
