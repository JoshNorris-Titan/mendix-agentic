---
id: SPB-124
title: "The starter's mirror scripts read the project settings through the suite's reader"
type: chore
status: in-review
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

- [x] create-mirror.mjs and add-layouts.mjs read settings through the suite's settings reader
- [x] They get the suite's defaults (unset checkout = main)
- [x] A setting of the wrong kind fails the project-file check, named as such

## Notes

Evidence 2026-11-05: merged (7204f4a, 7b3063f, review fix 1cad2a4). New plugins/mendix-starter/scripts/project-settings.mjs calls lib/settings.mjs --workspace via suite.mjs; starter's first tests mirror-scripts.test.mjs; live check-only runs on spb-starter in planning/reviews/spb-124-evidence/checks.txt. Starter 5/5.
