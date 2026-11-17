---
id: SPB-029
title: Import and export mappings on structures from the new route
type: story
status: in-review
priority: P2
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, integrations]
depends_on: [SPB-028]
requested_by: 
---


# SPB-029 — Import and export mappings on structures from the new route

## Context

`integrations.md` already doubts import mapping elements are authorable over MCP. Prove import and export mappings on a structure made by SPB-028's route, on all three versions, and document what still needs Studio Pro.

## Acceptance criteria

- [x] Probed on 11.12.6 and 11.15.0: MCP refuses mapping documents on both; the model service creates them (evidence in `planning/reviews/spb-029-evidence/`)
- [x] `json.mjs mapping` (Josh, Gate 1 2026-11-16: build the command in this ticket) creates non-persistent mapping entities, associations, and import and/or export mappings from a JSON structure, reads them back, and refuses name clashes and shapes it can't map
- [x] Unit tests cover the rules (import leaves list levels out; export keeps them, Find, one parameter; association ownership) and the command against a fake model service
- [x] Proven live with `mx check` on a full copy holding the mappings: 11.12.6, 11.15.0 and 11.12.2
- [x] Where the command refuses (a list at the top, a list of lists) the hand-off is documented: map by hand in Studio Pro
- [x] `integrations.md`, `tested-limits.md` and `tools.md` updated

## Notes

From SPB-027: 11.12.x MCP refuses JSON structures entirely. Expect mappings to need the model service too; probe MCP first, then the model service, on each version.

### Evidence (2026-11-16)
- **Probe:** `planning/tools/probe-json-mappings.mjs` on 11.15.0 (`11.15.0-ameristar-proof.json`). MCP refuses Import/ExportMapping ("cannot be created"; read gives "Unknown document type"). 11.12.6 MCP read gives "Unknown document type" too. The model service created both mappings, and they were on disk.
- **Rules found** with Studio Pro's checker and `mx check` as judges (details in `tested-limits.md`):
  - import leaves list levels out;
  - export keeps them unmapped;
  - export objects may not `Create` (that crashed `mx check`); items use `Find`;
  - a single nested object's association is owned by its parent (CE0295 otherwise).
- **Studio Pro's checker can't be trusted alone.** It said "No errors found" straight after a write that `mx check` rejected, and for mappings that didn't exist.
- **Command:** `skills/autonomous/scripts/json-mapping.mjs` (plan) and `json.mjs mapping` (write, read back, clash checks). Reference shapes: the throwaway's FeedbackModule mappings (`11.12.6-feedback-mappings.json`).
- **Live** (`planning/tools/prove-json-mapping-command.mjs`, rich sample: nested objects, lists of objects, lists of values, 6 types). For each version: 6 entities, 5 associations and both mappings created and read back, on disk, then `mx check` on a full copy that holds them:
  - 11.15.0: 0 errors (`11.15.0-mx-check.txt`);
  - 11.12.6: 0 errors (`11.12.6-mx-check.txt`);
  - 11.12.2 tt-proof: 5 errors, all SPB-015 leftovers (four CE0007, one CE0066 on `Main`); none mention ZZ_MapCmd (`11.12.2-mx-check.txt`). MCP mapping read gave "Unknown document type" (`11.12.2-mcp-mapping-read.txt`). Titan Time and WebCoQuote were closed with Josh's go-ahead (no save prompt) and reopened, with the port back to 7787.
- **Tests:** 3 new tests; `node --test plugins/mendix-agentic/test/*.test.mjs` gives 505 pass, 0 fail.
- **Not proven here:** that the app really imports and exports a message through these mappings at runtime. That's added to SPB-030's end-to-end run.
- **Fresh no-context review, 8 findings, all addressed:**
  1. All names (mapping names, modules, `--root`) are now checked before anything is written. A failure after the write removes what the call made (tested).
  2. Entity and attribute names use the full reserved list (`Default_`, `Class_`, `Id_`; tested).
  3. A second call reuses an exact earlier entity set, so export can follow import; a different set is refused (tested, and live: `*-rules.json` `export.reused: true` on 11.12.6 and 11.15.0).
  4. Evidence re-recorded with `planning/tools/probe-json-mapping-rules.mjs`:
     - MCP create and read refused on 11.12.6 (`11.12.6-rules.json`) and 11.15.0 (`11.15.0-rules.json`); on 11.12.2 only the read was tried.
     - Four broken variants were passed by Studio Pro's check and caught by `mx check` with CE0061, CE0272, CE0295, CE5015 and the `Create` crash, on both versions (`*-rules-mx-check*.txt`).
     - Studio Pro's check said "No errors found" for a missing mapping on 11.15.0, and "Could not find" on 11.12.6.
  5. Mapping names that differ only in case are caught (list-based; tested).
  6. The read-back now checks attribute types, non-persistence and association direction (a reversed association is tested).
  7. SPB-030's live-path criterion now names `mapping` and the command line.
  8. `--root` is validated, association names are de-duplicated, and `research-notes.md` is updated and rebuilt.
- **New finding:** Studio Pro 11.12.6 exited by itself shortly after a deliberately broken import mapping was written (`tested-limits.md`).
- **Note:** the 11.12.2 live run used the build before these review fixes. The fixes add checks and naming and leave the written trees for this sample unchanged; the rules run on 11.12.6 and 11.15.0 used the fixed build.
