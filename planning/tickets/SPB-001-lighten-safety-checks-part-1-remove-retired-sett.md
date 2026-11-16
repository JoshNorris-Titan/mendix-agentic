---
id: SPB-001
title: Lighten safety checks — part 1, remove retired-settings support and mirror leftovers
type: chore
status: done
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

- [x] Brookfield's `mendix-project.json` has been checked and uses no retired setting (`mirror`, `workflow.steps`, `gate1.output`, `git.freeRepos`, `screenDemo.dev`, `screenDemo.mirrorPort`, `mirror.mendixInstall`, target `"mirror"`/`"dev"`, `"mirror"` in `workflow.skip`), or it has been fixed to stop using them
- [x] Confirmed that the settings reader ignores a key it doesn't recognise rather than rejecting the file
- [x] The retired-settings support is gone from `lib/settings.mjs` (`RETIRED_WHY`, `RENAMED`, `retiredSettings()`, `current()`, the retired warnings), along with its tests and any calls to it from the workspace doctor or session start
- [x] `hooks/shell-gate.mjs` is deleted, the hooks that imported it no longer do, and the `hooks.json` matchers are anchored to `^mcp__mendix__…$`
- [x] The legacy `toolUseIds` fallback in `hooks/lib.mjs` (around line 159) is removed
- [x] The leftover mirror references are gone from the tests (six-gates, ticket-flow, screen-demo, side-repos and core) and from the history comments in `require-approval.mjs`
- [x] Ships as a mendix-agentic release: version bumped, a CHANGELOG entry saying what a project gets, and the plugin's tests passing
- [x] The diff has been reviewed by a fresh subagent with no context

## Notes

- Source: the three-agent cut review on 2026-11-16, safety-checks findings 1–4.
- Proof copies `tt-proof` and `wq-proof` still use the retired keys. They lose the "delete this" hint, which is acceptable.
- The other findings will be weighed on a separate pros/cons page before anything else is ticketed.

**Evidence (2026-11-16).** Brookfield, Titan Time, WebCoQuote, Ameristar, DataConnect, Purchasing files checked: no retired keys. New test "a key the reader doesn't know is ignored" passes. RETIRED_WHY/RENAMED/retiredSettings/current gone from lib/settings.mjs; shell-gate.mjs deleted, matchers anchored (six-gates test checks); legacy toolUseIds fallback removed; mirror references removed from the named tests and require-approval.mjs. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
