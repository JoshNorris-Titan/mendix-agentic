---
id: SPB-001
title: Lighten safety checks — part 1, remove retired-settings support and mirror leftovers
type: chore
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [suite, safety-checks]
depends_on: []
requested_by: 
---

# SPB-001 — Lighten safety checks — part 1, remove retired-settings support and mirror leftovers

## Context

A review of the suite on 2026-11-16 found that it is bigger than it needs to be, and the safety checks most of all. Josh is the only user, isn't planning to sell the suite, and is fine with the occasional mistake, so the checks can be lighter. This is the first batch: four cuts that are low risk and lose nothing that matters. If it isn't done, the suite keeps carrying code for settings and a "mirror" setup that no project uses any more.

## Acceptance criteria

- [ ] Brookfield's `mendix-project.json` has been checked and uses no retired setting (`mirror`, `workflow.steps`, `gate1.output`, `git.freeRepos`, `screenDemo.dev`, `screenDemo.mirrorPort`, `mirror.mendixInstall`, target `"mirror"`/`"dev"`, `"mirror"` in `workflow.skip`), or it has been fixed to stop using them
- [ ] Confirmed that the settings reader ignores a key it doesn't recognise rather than rejecting the file
- [ ] The retired-settings support is gone from `lib/settings.mjs` (`RETIRED_WHY`, `RENAMED`, `retiredSettings()`, `current()`, the retired warnings), along with its tests and any calls to it from the workspace doctor or session start
- [ ] `hooks/shell-gate.mjs` is deleted, the hooks that imported it no longer do, and the `hooks.json` matchers are anchored to `^mcp__mendix__…$`
- [ ] The legacy `toolUseIds` fallback in `hooks/lib.mjs` (around line 159) is removed
- [ ] The leftover mirror references are gone from the tests (six-gates, ticket-flow, screen-demo, side-repos and core) and from the history comments in `require-approval.mjs`
- [ ] Ships as a mendix-agentic release: version bumped, a CHANGELOG entry saying what a project gets, and the plugin's tests passing
- [ ] The diff has been reviewed by a fresh subagent with no context

## Notes

- Source: the three-agent cut review on 2026-11-16, safety-checks findings 1–4.
- Proof copies `tt-proof` and `wq-proof` still use the retired keys. They lose the "delete this" hint, which is acceptable.
- The other findings will be weighed on a separate pros/cons page before anything else is ticketed.
