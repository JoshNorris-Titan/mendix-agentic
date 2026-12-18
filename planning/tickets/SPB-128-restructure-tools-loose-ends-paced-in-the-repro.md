---
id: SPB-128
title: "Restructure tools' loose ends — paced() in the repro and prove scripts, themesource leftovers, held folders"
type: chore
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, planning-tools]
depends_on: []
requested_by: 
---

# SPB-128 — Restructure tools' loose ends — paced() in the repro and prove scripts, themesource leftovers, held folders

## Context

From SPB-098 (2.27.0) and its review (reviewer G): repro-module-hang.mjs and prove-restructure.mjs don't use restructure's paced() and leave themesource/zz* folders behind; themesourceDir('..') still resolves outside the checkout (only the hold refuses it); held folders of kept applies under .claude/state are never cleaned up.

## Acceptance criteria

- [ ] repro-module-hang.mjs and prove-restructure.mjs pace module calls through paced() and remove their themesource/zz* folders
- [ ] themesourceDir refuses a module name that resolves outside themesource, with a test
- [ ] Held folders of applies that were kept are cleaned up (or aged out), with a test

## Notes
