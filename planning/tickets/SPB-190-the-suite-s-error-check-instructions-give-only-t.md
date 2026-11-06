---
id: SPB-190
title: "The suite's error-check instructions give only the 11.15 argument shape"
type: bug
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-190 — The suite's error-check instructions give only the 11.15 argument shape

## Context

From SPB-162 (2026-11-05): 11.12.x refuses filters.documentNamePrefix and {} (documents list required; no whole-app check). Still 11.15-only: hooks/error-gate.mjs:59 (block message), studio-pro-authoring/SKILL.md:39, agents/model-reviewer.md:112, reference/domain-model.md, microflows.md, expressions-and-errors.md, scripts/check-all.mjs:69. Give both shapes by version, as the starter now does (new-mendix-project/reference/manual-steps.md 'The whole-app error check').

## Acceptance criteria

- [x] Every place the ticket lists (error-gate block, studio-pro-authoring SKILL.md, model-reviewer, domain-model, microflows, expressions-and-errors, check-all) gives both shapes by version, matching the starter's whole-app section
- [x] The error gate's block message writes out the call for the project's version; untested versions get both shapes and are told to read the tool's schema
- [x] check-all.mjs sends the right shape (typed names on 11.12.x) and never counts 'Could not find' as clean
- [x] Shipped in a suite release

## Notes

Merged e075ad8 (788590f, review fix d6e6752) 2026-11-05: also gate-6-verify, view-entities-oql, scripts.md. errorCheckShape returns a shape only for 11.15.x and 11.12.x (review fix). instruction-texts test parses each call's shape and was shown red on a mangled call (planning/reviews/spb-190-evidence/3-text-test-shown-red.txt). Suite 376/376 on main after the merge.

Shipped in 1.19.0 (2026-11-06).
