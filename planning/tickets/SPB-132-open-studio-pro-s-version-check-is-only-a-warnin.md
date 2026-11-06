---
id: SPB-132
title: "open-studio-pro's version check is only a warning on Node 22.5 to 22.12"
type: bug
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-132 — open-studio-pro's version check is only a warning on Node 22.5 to 22.12

## Context

Found by SPB-112's fresh-context review (2026-11-03). launch.mjs reads the .mpr's _MetaData._ProductVersion through node:sqlite, which needs --experimental-sqlite on Node 22.5-22.12; there mprSavedBy returns null and the refusal of a model saved by another version turns into a warning that doesn't name the cause. This machine runs 22.22.3. Fix: name Node as the cause, or retry with the flag.

## Acceptance criteria

- [x] On a Node where node:sqlite needs --experimental-sqlite the .mpr version is read through a child Node with the flag, so a wrong-version model is still refused
- [x] When the version can't be read the warning names the cause (old Node, unreadable file, helper couldn't start / timed out / was killed / failed)
- [x] The read never writes the model file on any Node (readOnly + PRAGMA query_only; missing file refused)

## Notes

Evidence 2026-11-05: merged 6e1d6e4 (51be301 + review fix 4dd0cf8). open-studio-pro.test.mjs 11/11. Node's sqlite docs: readOnly first appears in v22.12.0, so 22.5-22.11 relied on query_only. No Node 22.5-22.12 installed here: the old-Node path is tested with a stub, the child read is real on 22.22.3. Fresh-context review found the mis-named failures; fixed.
