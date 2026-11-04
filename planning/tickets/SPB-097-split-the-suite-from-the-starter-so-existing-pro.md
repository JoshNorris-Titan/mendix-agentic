---
id: SPB-097
title: Split the suite from the starter so existing projects can take it
type: epic
status: in-progress
priority: P1
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-097 — Split the suite from the starter so existing projects can take it

## Context

The agentic Mendix suite (Studio Pro authoring tools, the gated workflow, the autonomous mode,
the safety checks) lives in the mendix-starter plugin, bundled with the tools for creating a new app
(the scaffold steps, the add-ons, the starter's house style such as its naming rules). Turning the
plugin on is all or nothing, so an existing project with its own rules gets the starter's opinions too.
Titan Time only turns it on for hands-off runs for that reason. Other pieces of the suite live outside
the plugin altogether (personal-folder copies of skills, per-project launchers, each project's own
agents and hooks).

Decided 2026-11-03: split it into two plugins in the same repo and marketplace. The suite goes into
every project and is what each project points at and upgrades. The starter is only for creating a new
app, and leaves that app already set up on the suite. Project rules stay in the project and win over
the suite's defaults.

## Acceptance criteria

- [ ] The suite is its own plugin, versioned on its own, with no new-app setup in it
- [ ] The starter is its own plugin that creates a new app already set up on the suite
- [ ] Every project loads a chosen suite version and is told when a newer one exists
- [x] Titan Time, Brookfield, WebCoQuote and Ameristar Orion X all run on the suite with their own rules on top

## Notes


SPB-101 (2026-11-03): the third criterion holds for Brookfield and Ameristar Orion X (mendix-agentic 1.1.0 from GitHub, version recorded, told when behind, one-step upgrade). It stays unticked until Titan Time and WebCoQuote are on it (SPB-102). The SPB-099 note that each project pins its own tag was disproved: Claude Code keeps one marketplace record per machine, so every project declares the same `release` branch (recorded in the plugin's `docs/starter-decisions.md`).

2026-11-04: criterion 4 ticked: all four projects run on suite 1.10.0 with their own rules on top (SPB-137, SPB-138, SPB-139, SPB-140; roll-up SPB-102 closed).
