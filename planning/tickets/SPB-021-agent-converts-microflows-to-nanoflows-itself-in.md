---
id: SPB-021
title: Agent converts microflows to nanoflows itself in interactive sessions
type: story
status: done
priority: P2
epic: 
estimate: M
assignee: josh
labels: [nanoflows, suite]
depends_on: []
requested_by: 
---


# SPB-021 — Agent converts microflows to nanoflows itself in interactive sessions

## Context

Josh asked (2026-11-16) for the agent to be able to convert a microflow to a nanoflow.
Unattended runs already can: `skills/autonomous/scripts/convert.mjs <Module.Flow> microflow|nanoflow`
drives Studio Pro's own Convert command through `convert-ui.ps1`, swaps the `MF_`/`NF_` prefix,
and reads the model back to confirm the new flow exists and the old one is gone. Interactive
sessions don't: the `mendix-nanoflows` skill prepares the flow, then asks Josh to right-click
→ Convert, and checks afterwards. That manual step is the only stop in nanoflow work that isn't
a gate, so it breaks goal 1 (plan to pushed branch with Josh only at Gate 1 and the plan).

Planned only — not started. Execute later.

## Plan

1. **Make the converter usable outside autonomous runs.** `convert.mjs` refuses unless Gate 3
   is open in the autonomous approvals store. Add an interactive mode (flag or a thin wrapper
   in `mendix-nanoflows/`) that skips that gate check but keeps every other guard: source must
   exist as the other kind, no name clash, read-back confirmation.
2. **Keep the safety pre-flight in front of it.** Before any convert to microflow, run
   `scan-nanoflows.py`; exit 1 still means stop (Path C). Require the model saved first
   (Convert deletes the original), and refuse with unsaved changes.
3. **Handle the "irreplaceable usages" dialog.** If `convert-ui.ps1` sees Studio Pro's warning,
   it must press *Show usages* (never Convert), capture the list, cancel, and report — the agent
   then stops and asks Josh.
4. **Rewrite `mendix-nanoflows` Path A/B steps 3 and 8** to call the converter instead of asking
   Josh, with a fallback to the manual right-click when UI automation fails (window not found,
   another Studio Pro in front, etc.).
5. **Prove it on the throwaway app** (`open-app.ps1 -App throwaway`): MF → NF, NF → MF, a flow
   with a nanoflow-only activity (must refuse), and one with an irreplaceable usage (must stop).
6. **Release.** Bump `mendix-agentic` in `plugin.json`, CHANGELOG entry, run plugin tests,
   update `studio-pro-authoring` docs and `planning/research-notes.md` (+ rebuild the html).

## Acceptance criteria

- [x] In an interactive session the agent converts a microflow to a nanoflow and back on the throwaway app with no click from Josh, and the read-back confirms each flip
- [x] A flow containing a nanoflow-only activity is refused before any conversion
- [x] A conversion that hits Studio Pro's irreplaceable-usages warning stops, reports the usages, and changes nothing
- [x] When UI automation can't reach Studio Pro, the skill falls back to asking Josh to convert by hand
- [x] `mendix-nanoflows` SKILL.md describes the agent-driven path; autonomous runs still convert as before
- [x] Released as a new `mendix-agentic` version with a CHANGELOG entry and passing plugin tests

## Notes

- Existing pieces: `plugins/mendix-agentic/skills/autonomous/scripts/convert.mjs`, `convert-ui.ps1`;
  `plugins/mendix-agentic/skills/mendix-nanoflows/SKILL.md`, `scan-nanoflows.py`.
- **Gate 1 approved 2026-11-17** (`planning/reviews/spb-021-gate-1.html`). Answers: on the
  irreplaceable-usages warning, press *Show usages*, collect the list, convert nothing, stop;
  no per-switch confirmation — convert without asking once the work is approved.
- **Evidence (2026-11-17, throwaway on 11.12.6, files in `planning/reviews/spb-021-evidence/`):**
  1. `1-to-nanoflow.txt` / `2-back-to-microflow.txt`: `MyFirstModule.MyFirstLogic` microflow → nanoflow → microflow, exit 0 each, read-back confirms new id and old gone.
  2. `3-blocked.txt`: `FeedbackModule.ACT_SubmitFeedback` (calls a nanoflow) refused by the scan before Studio Pro was touched, exit 1.
  3. `4-usages.txt`: `MF_SPB021_Target` (called by `MF_SPB021_Caller`, test pair built over MCP) — warning caught, Show usages pressed, usage listed, exit 3; model after shows both still microflows.
  4. `5-studio-pro-closed.txt`: app not open → "isn't open in Studio Pro", exit 1; SKILL.md exit-1 row says fall back to Josh.
  5. SKILL.md Paths A/B call `convert-flow.mjs`; autonomous `convert.mjs` unchanged apart from the shared usages handling.
  6. `plugin.json` 2.10.0, CHANGELOG entry, `node --test plugins/mendix-agentic/test/*.test.mjs` → pass 524, fail 0.
- **Review (fresh no-context subagent):** one low finding — the hazard scan matched by name only, so a same-named
  nanoflow in another module could wrongly refuse. Fixed: `convert-flow.mjs` reads the scan's `--json` and judges only
  the flow's own unit. Re-proved `3-blocked.txt`; tests pass 524, fail 0.
- **Closed 2026-11-17** on Josh's say-so. Close-out: filed the Marketplace-module gap as a backlog ticket; nothing cancelled or deferred; no decision records exist.
