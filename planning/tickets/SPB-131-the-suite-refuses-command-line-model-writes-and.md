---
id: SPB-131
title: The suite refuses command-line model writes and writes into the checkout, with a project allow list
type: story
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-112]
requested_by: 
---

# SPB-131 — The suite refuses command-line model writes and writes into the checkout, with a project allow list

## Context

Split from SPB-112's sort (rows lt9, rp5). The lint toolkit says every mxcli write form is blocked, but that block is the projects' own guard-exec.sh hook; the suite has none, so it's false in suite-only projects. Nothing stops a Bash or PowerShell write into the checkout; Titan Time edits theme files there on purpose, so it needs an allowed-paths setting.

## Acceptance criteria

- [ ] 

## Notes
