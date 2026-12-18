---
id: SPB-131
title: "The release steps run planning/tools' tests as well as the plugin's"
type: chore
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, release]
depends_on: []
requested_by: 
---

# SPB-131 — The release steps run planning/tools' tests as well as the plugin's

## Context

From SPB-130 (2026-12-11): 2.27.0's pre-release full suite ran only plugins/mendix-agentic/test, so two planning/tools tests (apps.test.mjs: SPB-090's token-path guard and SPB-100's loadApps guard) were failing on main unseen. Add 'node --test planning/tools/*.test.mjs' to the Releasing steps in plugins/mendix-agentic/README.md (ships with the next release).

## Acceptance criteria

- [x] README's Releasing steps run `node --test planning/tools/*.test.mjs` before tagging
## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0): plugins/mendix-agentic/README.md Releasing step 2 runs the suite's, the starter's and `node --test planning/tools/*.test.mjs`, all before tagging; used for this release (2.36.0).
