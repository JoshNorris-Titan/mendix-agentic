---
id: SPB-136
title: The starter writes mirror.remote false when the kickoff says no remote
type: task
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-136 — The starter writes mirror.remote false when the kickoff says no remote

## Context

Filed from SPB-126 (2026-11-04). The suite's mirror engine now reads .claude/mendix-project.json -> mirror.remote (false: never add a remote or push; the mirror's CLAUDE.md says so). The starter's scaffold-mirror honours 'no remote' by not creating one, but does not record it, so a later session doesn't know. It should write mirror.remote: false into the new workspace's settings.

## Acceptance criteria

- [x] create-mirror.mjs --no-remote records mirror.remote:false, keeping the rest of the file (BOM, line endings, indent)
- [x] scaffold-mirror passes the flag for 'no remote' / 'no mirror git'
- [x] Nothing is written into a settings file that fails its check, and a non-block setting is never replaced

## Notes

Evidence 2026-11-05: merged (3ac6a84, 07719f0, review fix 1cad2a4). Tests in mirror-scripts.test.mjs; planning/reviews/spb-136-evidence/tests.txt.
