---
id: SPB-072
title: Release 11.17 support and prove it on a project copy
type: task
status: backlog
priority: P1
epic: SPB-066
estimate: M
assignee: josh
labels: []
depends_on: [SPB-067, SPB-068, SPB-069]
requested_by: 
---

# SPB-072 — Release 11.17 support and prove it on a project copy

## Context

Release the suite version with 11.17 support, move the release branch, and prove a ticket from plan to pushed branch on an 11.17 proof copy.

## Acceptance criteria

- [ ] `plugin.json` bumped, CHANGELOG entry says what each project gets and what an 11.17 project must do, plugin tests pass
- [ ] The release branch matches the new tag (`git ls-remote origin refs/heads/release`)
- [ ] On an 11.17 copy of Ameristar Orion X (local bare remote) an interactive ticket runs from plan to a pushed ticket branch: model writes, error gate, app run, commit and push through the connection
- [ ] research-notes.md (and its html), README and studio-pro-authoring are updated; a ticket exists for hands-off runs on 11.17

## Notes
