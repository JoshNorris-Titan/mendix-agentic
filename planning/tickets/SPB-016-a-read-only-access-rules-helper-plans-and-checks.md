---
id: SPB-016
title: A read-only access-rules helper plans and checks rule changes
type: story
status: in-progress
priority: P1
epic: 
estimate: M
assignee: josh
labels: [studio-pro, security]
depends_on: [SPB-015]
requested_by: 
---

# SPB-016 — A read-only access-rules helper plans and checks rule changes

## Context

Rules combine with OR and one role can sit in several rules (ProjectManager is in two on Main.Assignment), so finding a rule by position or role alone can change the wrong one. A helper resolves the rule by roles plus XPath, snapshots every rule, prints the exact calls and checks afterwards that only the intended change landed. Prep from SPB-294 (removed 2026-11-16, recoverable with git show 80f636f) covers the read shapes, the Main.Assignment example and the matching problem.

## Acceptance criteria

- [ ] `studio-pro-authoring/scripts/access-rules.mjs` is read-only. `plan` takes an entity, a role, an optional XPath fragment and the change (member rights, XPath, create/delete, roles, or a new rule); it resolves indexes live, saves a snapshot of every rule with every member, and prints the exact `ped_update_document` arguments, plus the remove-and-re-add fallback where the spike showed in-place edits are refused.
- [ ] A rule is matched by its module roles plus XPath, never by position; a member by its qualified attribute or association name. No match or more than one match exits non-zero and lists the candidates with their XPath. A change to a rule that also holds other roles is called out in the output.
- [ ] `check --snapshot` re-reads live and prints `CHANGED` for each intended difference and `UNEXPECTED` for any other; absent `accessRights` reads as `None`; rules are keyed by roles + XPath so a re-added rule still compares. Exit 0 only when every intended change landed and nothing else moved.
- [ ] `test/access-rules.test.mjs` covers single match, ambiguous role, unknown member, absent-as-None, and a re-added rule, against fixtures shaped like `Main.Assignment`'s six rules; the plugin tests pass.
- [ ] One live run on the throwaway: plan, write over MCP, check exits 0.

## Notes
