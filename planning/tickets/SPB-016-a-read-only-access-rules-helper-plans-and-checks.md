---
id: SPB-016
title: A read-only access-rules helper plans and checks rule changes
type: story
status: done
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

- [x] `studio-pro-authoring/scripts/access-rules.mjs` is read-only. `plan` takes an entity, a role, an optional XPath fragment and the change (member rights, XPath, create/delete, roles, or a new rule); it resolves indexes live, saves a snapshot of every rule with every member, and prints the exact `ped_update_document` arguments, plus the remove-and-re-add fallback where the spike showed in-place edits are refused.
- [x] A rule is matched by its module roles plus XPath, never by position; a member by its qualified attribute or association name. No match or more than one match exits non-zero and lists the candidates with their XPath. A change to a rule that also holds other roles is called out in the output.
- [x] `check --snapshot` re-reads live and prints `CHANGED` for each intended difference and `UNEXPECTED` for any other; absent `accessRights` reads as `None`; rules are keyed by roles + XPath so a re-added rule still compares. Exit 0 only when every intended change landed and nothing else moved.
- [x] `test/access-rules.test.mjs` covers single match, ambiguous role, unknown member, absent-as-None, and a re-added rule, against fixtures shaped like `Main.Assignment`'s six rules; the plugin tests pass.
- [x] One live run on the throwaway: plan, write over MCP, check exits 0.

## Notes

### Evidence (2026-11-16)
- `scripts/access-rules.mjs` + `scripts/lib/access-rules-core.mjs` (pure logic), read-only through lib/mcp.mjs. Matches rule by roles + XPath (`--xpath-has`, `--xpath-is`, `--no-xpath`), member by name; no match / ambiguous / unknown member / duplicate key exit 1 with candidates; other roles called out (ALSO AFFECTS). Only 11.12.6 and 11.15.0 trusted for remove rule and set default/member rights; every other version gets Studio Pro steps; member remove+add never printed.
- `check` prints CHANGED / UNEXPECTED / NOT LANDED / MOVED (info), runs ped_check_errors, exits 0 only when clean.
- Tests: test/access-rules.test.mjs 19 cases on a Main.Assignment-shaped fixture; full plugin suite 483/483 on main after merge.
- Live runs on throwaway 11.12.6 (MyFirstModule.ZZ_AccessItem2): run 1 ReadWrite->ReadOnly, check exit 0 (944252e); run 2 after review fixes, back to ReadWrite, "ERROR CHECK clean", exit 0 (efcf00b). Logs: planning/reviews/spb-016-evidence/.
- Fresh no-context review of 8cf0efb: no high findings; 4 medium/low (check skipped error check, key collision on change, XPath whitespace/substring selection, version gate too wide) fixed in be9f5ea and proved live in efcf00b.
