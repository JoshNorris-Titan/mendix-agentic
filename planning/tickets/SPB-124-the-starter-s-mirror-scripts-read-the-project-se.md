---
id: SPB-124
title: "The starter's mirror scripts read the project settings through the suite's reader"
type: chore
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-124 — The starter's mirror scripts read the project settings through the suite's reader

## Context

Found by SPB-109's fresh-context review (2026-11-03). The starter's scaffold-mirror scripts (create-mirror.mjs, add-layouts.mjs) still parse .claude/mendix-project.json themselves, with no checkout default. The suite's settings test only covers the suite. The starter is its own plugin, so it can't import the suite's lib/settings.mjs by a relative path; it needs a way to find the loaded suite, or the scripts call the suite's 'node lib/settings.mjs' command.

## Acceptance criteria

- [ ] 

## Notes
