---
id: SPB-028
title: One JSON structure route for every version
type: story
status: in-review
priority: P1
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, integrations]
depends_on: [SPB-027]
requested_by: 
---


# SPB-028 — One JSON structure route for every version

## Context

Build the one way the suite makes a JSON structure, picked from SPB-027's findings, and use it on every version, 11.15 included (parity rule on SPB-026).

## Acceptance criteria

- [x] A suite script turns a JSON sample into a JSON structure in Studio Pro's own tree shape and creates it through the model service, on every version (11.15 included; Josh chose one route, 2026-11-16). It refuses samples with null values or empty arrays, which lose their types.
- [x] It reads the tree back through the model service and refuses on any difference from what it wrote. A change to an existing structure regenerates the tree and lists the fields added and removed.
- [x] Unit tests cover the generator against the 11.15-derived trees in `planning/reviews/spb-027-evidence/` (S1 and S2 at least, plus nested objects, arrays of values, booleans and dates).
- [x] Proven live on throwaway (11.12.6), tt-proof (11.12.2) and ameristar-proof (11.15.0): the created structure reads back, and `mx check` on a full copy shows no JSON errors.
- [x] A workspace without a model service (no `autonomous.modelPort`) gets a clear message saying what to set, never a silent fallback to MCP. The onboarding docs say how to turn it on.
- [x] `integrations.md` describes this route on every version and drops the interim version note.

## Notes

From SPB-027: on 11.12.x MCP can't create, read, change or error-check a JSON structure (read says "Unknown document type"), so every JSON step there, reads included, goes through the model service, and `mx check` is the error check. The route needs the app opened with a `modelPort`. After an MCP module create, look the module up again for up to 10 s (11.12.2). Studio Pro's tree rules and generator helpers: `tested-limits.md` and `probe-json-structures.mjs`. **Decided (Josh, 2026-11-16): option 1.** Generate the tree and create through the model service on every version, 11.15 included. One path to test and keep right.

### Evidence (2026-11-16)
- **Route:** `skills/autonomous/scripts/json-tree.mjs` builds the tree (Studio Pro 11.15's rules: Humanizer 2.14's singulars and Mendix.Common's reserved words, both read from the Studio Pro install). `json.mjs create|update|show` writes and reads through `model.mjs` (Gate 3 checked). Refusals cover null, empty lists, mixed-type value lists, items that disagree, duplicate keys and invalid JSON. Update replaces the tree and lists the fields added and removed, plus the mappings that use the structure.
- **Matches Studio Pro:** reference trees were built by 11.15.0 itself on ameristar-proof: 28 samples, saved as `test/fixtures/json-structures/studio-pro-11.15.0.json`. Every sample that isn't refused gives an identical tree, including a 97-name plural list. Live on 11.15 the suite's tree for the proof sample equals Studio Pro's own: `planning/reviews/spb-028-evidence/11.15.0-suite-vs-studio-pro.json` (`same: true`).
- **Tests:** `test/json-structures.test.mjs` has 9 tests: fixtures, names, types, refusals, the diff, create/update/show against a fake model service, the read-back mismatch, and the no-service message. Full plugin run: `node --test plugins/mendix-agentic/test/*.test.mjs` gives 501 pass, 0 fail.
- **Live:** `planning/tools/prove-json-route.mjs` (create sample 1, update to sample 2 with 3 fields added and 11 removed, show, unit on disk), then `mx check` on a full copy holding the structure, then clean.
  - 11.15.0 ameristar-proof: all steps ok, 0 errors.
  - 11.12.6 throwaway: all steps ok, 0 errors.
  - Files are in `planning/reviews/spb-028-evidence/`.
  - 11.12.2 tt-proof: all steps ok. `mx check` gave 5 errors, all SPB-015 leftovers (four CE0007 on `ZZ_AccessRules.ZZ_Item`, one CE0066 on `Main`), none about JSON. Titan Time and WebCoQuote were closed with Josh's go-ahead (no save prompt) and reopened afterwards, with the 11.12.2 port set back to 7787.
- **No model service:** `json.mjs` stops with a message naming `autonomous.modelPort`, says to reopen Studio Pro through the suite when there's no unsaved work and to ask Josh otherwise (Josh's Gate 1 answer), and says never to fall back to MCP (tested).
- **Also changed:** `model.mjs` looks a module up by query when the unit list misses it, and puts a 2-minute limit on every model-service request. A module `DELETE` on 11.15 once never replied and left Studio Pro's MCP and model service hung until a restart; this is recorded in `tested-limits.md`.
- **Fresh no-context review, 8 findings, all addressed:**
  1. The mappings check was never run live. It now runs against the throwaway's real mappings (`planning/tools/prove-json-mappings.mjs`): `JSON_AppInsightsResponse` → `IMM_PostResponse`, `JSON_AppInsightsRequest` → `EXM_PostFeedback` (`spb-028-evidence/11.12.6-mappings-*.json`). A list that fails is now reported, not taken as "none".
  2. **The live runs used the proof script's own model-service client, not the suite's `model.mjs` path** (Gate 3 check, `freshIds`, time limit, module lookup) or the `json.mjs` command. What's proven live is the JSON logic (`createStructure`/`updateStructure`/`showStructure`/`mappingsUsing`). The suite's own path runs end to end in SPB-030, under a real plan approval; that's now one of SPB-030's criteria. `11.15.0-suite-vs-studio-pro.json` came from creating the same sample 2 over MCP (`ped_create_document`, `ZZ_JsonRoute.JSON_ProofSp`) and reading both trees through the model service.
  3. Dates: impossible dates, years 0–99 and `/Date(ms+hhmm)/` are now handled as Newtonsoft does (tested).
  4. Duplicate keys inside list items are now refused (tested).
  5. Merge comment corrected: Studio Pro keeps the first item's value.
  6. The time limit now covers the reply's body too.
  7. `create` refuses a name that differs only in case (tested); a clash with another document type is left to `mx check`.
  8. The "one item per list" doc line was corrected.
- Tests after fixes: `node --test plugins/mendix-agentic/test/*.test.mjs` gives 502 pass, 0 fail.
