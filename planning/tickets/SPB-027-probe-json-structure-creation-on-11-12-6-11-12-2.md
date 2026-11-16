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

### Evidence (2026-11-16, second run after the no-context review)
- `probe-json-structures.mjs` (fixed after review: per-document error check, Studio Pro's real tree shape, model-service create with request and reply logged, unit file checked on disk, `--keep`/`--clean`) ran on throwaway 11.12.6 (7796), tt-proof 11.12.2 (7782) and ameristar-proof 11.15.0 (7790). Files: `planning/reviews/spb-027-evidence/` and its README. The first run is in `run1-superseded/`.
- **11.12.6 and 11.12.2:** MCP refuses all four attempts ("cannot be created" / "not supported"). The model-service create gives `tree-built`, the per-document `ped_check_errors` says "No errors found", and the unit file is on disk with no save.
- **11.15.0:** MCP create and snippet change give `tree-built`: the tree equals the probe's generated tree field by field, so the generator matches Studio Pro. MCP's read never shows the tree (`mcpShowsTree: false` on every attempt). `add` on `/elements` is refused. A constructor tree with other names is dropped in favour of the snippet's tree. The model-service create also gives `tree-built`. Every error check is clean, and every unit is on disk.
- **`mx check` on full copies holding `JSON_OrderMs`** (header in each file proves it was there): 11.12.6 0 errors, 11.15.0 0 errors. 11.12.2 gives 5: four CE0007 on SPB-015's `ZZ_AccessRules.ZZ_Item` and one CE0066 on `Main`'s domain model (likely the same leftovers). None is about JSON.
- `tested-limits.md` "JSON structures on three versions" has the row-per-operation table and Studio Pro's tree rules. `research-notes.md` is updated and rebuilt.
- **Route for SPB-028 (parity):** the model service creates and reads on every version, and its read-back is the check 11.15 lacks over MCP. Open choice for SPB-028: generate the tree ourselves everywhere, or on 11.15 create over MCP and only read back through the model service.
- Cleanup: every `--clean` run deleted ZZ_Json (`moduleLeft: false`). The 11.12.2 port was restored to 7787, and Titan Time and WebCoQuote were reopened. Both were closed with no unsaved model work; Titan Time had one saved, uncommitted theme `.scss` change, untouched.
- `planning/tools/apps.json`: tt-proof (8782) and ameristar-proof (8791) get a model service when opened.
- Fresh no-context review: 8 findings, all addressed in this run (evidence recorded, probe bugs fixed, CE0066 attributed accurately, samples named S1/S2, the constructor-tree reasoning written down).
- Second fresh no-context review: no probe bug changed a result. Fixed from it:
  - On 11.12.x, `ped_read_document` refuses even an existing structure ("Unknown document type"), so its "No errors found" is not a real check there; `mx check` is.
  - On 11.12.x, tree equality is a round trip only.
  - `integrations.md` now carries a version note.
  - The README says when the lookup retry was added.
  - The probe refuses an existing module (so `--clean` only deletes what a probe made), and its comments name the prefix check and attempt 3's label.
