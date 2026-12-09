---
id: SPB-071
title: Use the connection on 11.17 for what used to need a workaround — layouts, snippets, Java actions, JSON mappings, security
type: story
status: in-review
priority: P2
epic: SPB-066
estimate: L
assignee: josh
labels: []
depends_on: [SPB-067]
requested_by: 
---

# SPB-071 — Use the connection on 11.17 for what used to need a workaround — layouts, snippets, Java actions, JSON mappings, security

## Context

11.17's connection supports layouts, snippets, building blocks, Java actions (plus compile_java), JSON structures, import and export mappings, project and module security, menus and delete-document. Today these go through the model service, the scaffold-page route or a Josh step.

## Acceptance criteria

- [x] On 11.17 Claude creates and changes a layout and a snippet itself; mendix-layouts says so (the paste route stays for 11.12/11.15)
- [x] On 11.17 Claude creates a Java action, changes its definition, and compiles with `compile_java`
- [x] On 11.17 JSON structures and import/export mappings go over the connection, or the old route stays with the reason recorded
- [x] On 11.17 module roles on a user role and access rules change over the connection, or the old route stays with the reason recorded
- [x] access-rules.mjs plans 11.17 updates (moved from SPB-067), proven on `throwaway-1117`
- [x] Each result is in tested-limits' 11.17 section with the probe that proved it

## Notes

Evidence (2026-12-09, `throwaway-1117`, MCP port 7800; every result is in `tested-limits.md`, *Security, layouts, Java, mappings on 11.17.0 (SPB-071)*; `mx check` on a copy of the checkout afterwards: "The app contains: 0 errors."):

- **Layout and snippet:** `ZZ_Layout1` and `ZZ_Snippet1` created, then changed (a region set, a widget inserted, documentation), and page `ZZ_PageUsesLayout` uses both through `pg_patch_page`; every `check-errors` "No problems found". `mendix-layouts` now opens with "Studio Pro 11.17: don't use this protocol"; the paste route stays for 11.12/11.15.
- **Java action:** `ZZ_JaGreet` created with a return type, three parameters inserted over two updates, documentation changed, all clean; the `.java` written with `write_file`; `compile_java` succeeded. A deliberate error answered `isError: false` with "Compilation failed" in the text (recorded in `java-actions.md` and `studio-pro-11.17.md`).
- **JSON and mappings:** `ZZ_JsOrder`, `ZZ_ImOrder`, `ZZ_ExOrder` created; `selectAllElements` + `mapAutomatically` via `call-method`; clean on a check in its own call. Automatic mapping writes the domain model: `documentsWritten` now lists the module's domain model for such a script (hooks test "a clean check after a method call in the same script clears nothing…").
- **Security:** new module role `ZZ_Reader` and its grant to user role `User` went over the connection. Removing a role (from a user role or a rule) has no script form ("expected an element ID"; "moduleRoles is a list"; nothing saved), so that stays a Studio Pro step, reason recorded in `studio-pro-11.17.md` and the `security.md` version table (11.17 column, checked by its test).
- **access-rules.mjs on 11.17:** `plan` reads through a script and prints one `lisp_run_script` script by element id. Run end to end: new rule (members built from the entity) → member rights → add role → XPath → remove rule, each `check` "OK: every intended change landed, nothing else moved, and the error check is clean"; remove-role printed Studio Pro steps. Unit test "11.17: every change but remove-role is a script…" in `test/access-rules.test.mjs`.
- **Stale check found on the way:** a `check-errors` in the same script after `call-method`/`delete-document` can answer for the earlier model; `after-tool.mjs` no longer lets it clear anything and says to check in a call of its own (same hooks test).
- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs`: 615 pass, 1 fail (test "every file in the plugin that drives Studio Pro is listed", failing before this work: SPB-063's `probe-background.ps1` isn't in the registry).
- Not proven: `security.mjs user-role-modules` (the model service) on 11.17; the copy wasn't opened with a model service.
