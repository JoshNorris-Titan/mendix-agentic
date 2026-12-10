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
