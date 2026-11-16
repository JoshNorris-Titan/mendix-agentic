---
id: SPB-027
title: Probe JSON structure creation on 11.12.6, 11.12.2 and 11.15
type: spike
status: in-review
priority: P1
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, integrations]
depends_on: []
requested_by: 
---

# SPB-027 — Probe JSON structure creation on 11.12.6, 11.12.2 and 11.15

## Context

We don't know what goes wrong (if anything) creating a JSON structure over MCP on 11.12.x. This finds out on all three versions, with 11.15 as the control, so SPB-028 builds the right route instead of guessing. 11.15 is probed both ways: what it does that 11.12 can't, and what it lacks.

## Acceptance criteria

- [x] A probe script (modelled on `probe-access-rules.mjs`) creates the `JSON_Order` sample from `integrations.md` in a `ZZ_` document on throwaway (11.12.6, 7796), tt-proof (11.12.2, 7782) and ameristar-proof (11.15.0, 7790), and reads it back
- [x] Each run records the call, whether it was accepted, the read-back (is the element tree filled, with names/types/paths), `ped_check_errors`, and `mx check`; raw output under `planning/reviews/spb-027-evidence/`
- [x] Each version is classed: refused / created with empty elements / created correctly / other, with the error text
- [x] Also tried on each version: create with an explicit `elements` tree in `documentContent`, and editing the snippet of an existing structure
- [x] `tested-limits.md` has a row per operation per version; any version that couldn't be reached is recorded with the reason

## Notes

Routes to weigh in SPB-028 if 11.12 fails: explicit element tree, page-editor-style clipboard paste, the `enable-json-structures-for-maia` flag (likely Maia-only), or a Josh hand-off step.

### Evidence (2026-11-16)
- `probe-json-structures.mjs` ran on throwaway 11.12.6 (7796), tt-proof 11.12.2 (7782) and ameristar-proof 11.15.0 (7790). Raw output and README: `planning/reviews/spb-027-evidence/`.
- **11.12.6 and 11.12.2: MCP refuses JSON structures outright**, with "Document type 'JsonStructures$JsonStructure' cannot be created" on create and "not supported" on update. Explicit trees are refused the same way.
- **11.15.0: MCP creates them and rebuilds the tree when the snippet changes, but its read never shows the tree** (name and snippet only). Explicit `elements` are ignored in the constructor and refused as an `add`. So 11.15 has no way to check the fields it got.
- **Studio Pro's model service works on all three.** `POST /model/units` with the full unit (snippet plus tree, fresh `$ID` on every element) created the 11.15 sample on 11.12.6 and on 11.12.2. The field-by-field tree matched 11.15's own, and it reached disk on both (11.12.2 included, with no Ctrl+S). `POST /model/query` reads the tree on every version.
- Checks: `ped_check_errors` gave "No errors found" for each structure on each version. `mx check` on full copies: 11.12.6 0 errors, 11.15.0 0 errors, 11.12.2 5 errors, all SPB-015's `ZZ_AccessRules` leftovers and none about JSON.
- Studio Pro's tree rules (PascalCase names, singular array item, `maxLength` 0/-1, quoted `originalValue`) are in `tested-limits.md` "JSON structures on three versions", which SPB-028's generator needs.
- **Route for SPB-028 (parity):** the model service creates the structure from a sample on every version, and its read-back check is the extra 11.15 lacks over MCP. One open question for SPB-028: whether to generate the tree ourselves on every version, or on 11.15 to create over MCP and only read back through the model service.
- Cleanup: ZZ_Json and its structures deleted on all three copies (confirmed by `list_modules`). The 11.12.2 MCP port was restored to 7787, and Titan Time and WebCoQuote were reopened. Those two had been closed with no unsaved work (clean git, no `*` in the title), per Josh's Gate 1 answer.
- `planning/tools/apps.json`: tt-proof (8782) and ameristar-proof (8791) now get a model service when opened.
