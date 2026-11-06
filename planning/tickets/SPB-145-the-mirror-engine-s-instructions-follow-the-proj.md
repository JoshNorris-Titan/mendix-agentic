---
id: SPB-145
title: "The mirror engine's instructions follow the project's step names and Studio Pro version"
type: bug
status: done
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [titan-time]
depends_on: []
requested_by: 
---

# SPB-145 — The mirror engine's instructions follow the project's step names and Studio Pro version

## Context

Found in SPB-137. mirror/template/CLAUDE.md says Gate 3 happens here and the build is Gate 4, the gates are in ..\CLAUDE.md, and on 11.15 every write saves itself. A project with its own step names (workflow.steps) or rules file (workflow.rules), or on 11.12, has to correct the engine's file in its own rules (Titan Time does, in main\CLAUDE.md). The engine file could name the steps neutrally or point at the settings.

## Acceptance criteria

- [x] `mirror/template/CLAUDE.md` names the steps by the project's `workflow.steps` (or neutrally) and points at the project's `workflow.rules` instead of `..\CLAUDE.md`
- [x] Its save-clock line is right for 11.12 as well as 11.15
- [x] Titan Time's `main\CLAUDE.md` drops its *Gate numbers* correction once its mirror has the fixed engine file

## Notes

From SPB-138's close-out review (2026-11-04), more of the mirror manual (`mirror/template/CLAUDE.md`, an engine file a project can't edit) that is wrong for a project like WebCoQuote: *Building pages* forbids layout grids and Data grid 2 (house style; WebCoQuote is Atlas-first, see SPB-149's standard mode); the dev server is given as 5173 with no setting (WebCoQuote runs on 5180, Titan on 5173–5174); *Git* says every command asks first, ignoring `git.freeRepos`; and `docs/port-procedure.md` says `--apply` needs "Josh's Gate 4 approval". WebCoQuote's root `CLAUDE.md` lists these overrides as a stopgap.

Merged e075ad8 (49120b7, c5511e5, review fix 1ae2fab) 2026-11-05: the mirror manual and port procedure name steps by role and point at workflow.steps / workflow.rules; save and build clocks by studioProVersion (11.12.2 hedged); git.freeRepos, dev port, standardMendixMode honoured. Fresh-context review: met apart from the port-procedure merge conflict (resolved keeping SPB-151's paragraph) and an over-firm 11.12.2 line (hedged). Project lines to drop after the release: planning/reviews/spb-145-evidence/project-lines-to-drop.txt (Titan Time main/CLAUDE.md 213-215 and one sentence of 217; WebCoQuote CLAUDE.md 53-58, local only).

Shipped in 1.19.0; all four mirrors' engines upgraded (2 files changed: CLAUDE.md, docs/port-procedure.md). WebCoQuote's override bullet dropped (local). Titan Time's correction is in Titan's team repo - split out to SPB-229.
