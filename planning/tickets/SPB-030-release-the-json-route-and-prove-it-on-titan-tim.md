---
id: SPB-030
title: Release the JSON route and prove it on Titan Time and Ameristar copies
type: task
status: in-review
priority: P1
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, release]
depends_on: [SPB-028, SPB-029]
requested_by: 
---

# SPB-030 — Release the JSON route and prove it on Titan Time and Ameristar copies

## Context

Ship the JSON route (SPB-028) and mapping findings (SPB-029) as a suite release, then prove it on real-project copies, including 11.15.

## Acceptance criteria

- [x] `plugin.json` version bumped; `CHANGELOG.md` says what each project gets, naming Titan Time, WebCoQuote, DataConnect, Purchasing (11.12.2), Brookfield (11.12.6) and Ameristar (11.15)
- [x] `research-notes.md` updated and `research-notes.html` rebuilt; plugin tests pass
- [ ] Fresh no-context review of the diff; findings fixed or answered
- [x] The suite's own path runs live under a real plan approval: `json.mjs create`, `update` and `mapping` through `model.mjs` (Gate 3, time limit, the command line), on 11.12.2 and 11.15.0
- [x] `autonomous.modelPort` is set for DataConnect and Purchasing (locally), and Brookfield's is on a pushed branch for Josh to merge (merging it is SPB-031), so their Studio Pro opens with the model service
- [x] At runtime the app imports a sample message through a `json.mjs mapping` import mapping and exports it back through the export mapping, on 11.12.2 and 11.15.0
- [x] One ticket-sized JSON change runs end to end on a Titan Time proof copy (11.12.2) and on the Ameristar proof copy (11.15.0)

## Notes

### Evidence (2026-11-17)
- **Gate 1 (Josh):**
  - model service on in the three projects via a pushed branch (Brookfield);
  - built-in database for the copies;
  - later choice: option 1, switch on the whole `autonomous` section (it carries the approval gate) in all three.
- **Release:** `plugin.json` 2.6.0, and a `CHANGELOG.md` entry naming every project and what it gets. `node --test plugins/mendix-agentic/test/*.test.mjs` gives 508 pass, 0 fail. `research-notes.md` was updated and rebuilt in SPB-029.
- **Practice ticket JSON-PROOF** on both copies; plan approved by Josh on the review page (`planning/reviews/spb-030-evidence/*-JSON-PROOF-plan.md`, approval lines at 01:20:49Z and 01:22:36Z). Each copy was opened with the suite's own `open-app.ps1` (model token under `%LOCALAPPDATA%\mendix-agentic`). The Ameristar copy got a workspace of its own (`C:\Users\Josh\Mendix\spb-015-proof\.claude\mendix-project.json`, review port 8819).
- **The suite's commands through `model.mjs`** (Gate 3, time limit, command line), on 11.15.0 and 11.12.2 (`*-run.log`):
  - `json.mjs create` gave 20 fields;
  - `mapping`: 6 entities, 5 associations, both mappings;
  - `update` added `currency` and named both mappings, then `update` back removed it;
  - `show`;
  - `settings.mjs after-startup`.
- **`mx check`** on full copies holding everything: 0 errors on 11.15.0 and 0 on 11.12.2 (`*-mx-check.txt`). The 11.12.2 copy first needed SPB-015's leftover `ZZ_` test items removed: `ZZ_AccessRules`, and `Main.ZZ_AccessItem`/`ZZ_AccessItemGroup`.
- **Runtime round trip:**
  - The test flow ASU_JsonRoundTrip (`planning/tools/prove-json-roundtrip.mjs`) imports the sample through IMM_Order and exports it through EMM_Order, as the after-startup flow, on the built-in database.
  - 11.15.0: app started through MCP's `mendix_app`; the log is read via `/app-logs/app.log` (`11.15.0-app.log`), giving "same JSON: true" (`11.15.0-roundtrip.txt`). The copy needed random private values for two constants first (`private-value.ps1`).
  - 11.12.2: app started with the suite's `run-app.ps1`. MCP has no app-log route on 11.12.2 and the Console isn't readable by UI automation, so the flow also stores both texts in a persistent `ProofResult`. The built-in database's SQL log gives "same JSON: true" (`11.12.2-db-insert.txt`, `11.12.2-roundtrip.txt`).
  - The only difference on both versions: the date is written `…00.000Z` for `…00Z`, which is the same moment.
- **Cleanup:** each copy's after-startup flow was restored (Main.ASU_App_OnStartup on 11.15.0, Core.ASU_OnStartup on 11.12.2) and ZZ_JsonProof deleted. Titan Time and WebCoQuote were closed with Josh's go-ahead and reopened, with the port back to 7787.
- **Model service on in three projects** (`setup.mjs`):
  - Brookfield on branch `chore/suite-autonomous-model-service` (91f014b, pushed, for Josh to merge; review 8816, model 8795; `main`'s uncommitted suite bump left alone);
  - DataConnect and Purchasing locally (not git repos; review 8817/8818, model 8788/8783), with backups `.claude/*.before-spb030`.
- **Fresh no-context review of the release, findings answered:**
  1. Brookfield isn't on its `main` until Josh merges. The criterion now says so, and the merge is ticketed (SPB-031). The worktree `Brookfield-wt-modelport` was removed; the pushed branch stays.
  2. The CHANGELOG's "what a project must do" now lists: take 2.6.0, the autonomous section (with its approval gate), open through the suite, and an approved plan for every write.
  3. Wording fixed: no Studio Pro 11.15 install is needed; the sample count is stated exactly; 11.12.x's check doesn't know the type (rather than "refuses"); the newly shipped files and the date are listed.
  4. **Evidence gaps, stated plainly:**
     - The 11.12.2 run log cut `create` and `show` short when written (`head`, `wc`). 11.15.0 has the full output of the same commands, and the module is deleted, so it can't be re-read.
     - The 11.12.2 `mx check` ran **before** `ProofResult` and the rebuilt flow were added. The model that actually ran was not `mx check`ed; the app starting with that flow as after-startup is the only proof it was valid.
     - Several steps are recorded in this session's transcript but have no file of their own: the app starts (`run-app.ps1` "answered 200 after 40 s" on 11.12.2, `mendix_app status running:true` on 11.15.0), each copy opened with `open-app.ps1`, the two `private-value.ps1` calls, and the port going back to 7787. They are listed in `planning/reviews/spb-030-evidence/README.md` as transcript-only.
     - The 11.15.0 app log has a start-up warning, "Failed to synchronize demo users" (a NullPointerException in the copy's demo users). It's unrelated to the round trip.
  5. Docs updated: `/app-logs/app.log` is readable on 11.15.0 (`tested-limits.md`, `unattended-run.md`, `SKILL.md`), there's no such route on 11.12.2, and `research-notes.md` is rebuilt.
  6. `prove-json-roundtrip.mjs`:
     - `check` now undoes the SQL quoting and `\u` escapes in the database's log, refuses an empty value, and takes the IN and OUT from the same run (the last OUT, and the last IN before it);
     - it reads values as text, so a Long above 2^53 is compared exactly;
     - the header lists `--persist`.
  7. `copy-client.mjs` takes an absolute `SPB_TOKEN_DIR`, and its header says so.
  8. Port check: no new clashes; the clashes that already existed (8810 Ameristar/starter, the proof copies sharing their project's model port) are unchanged. Brookfield's `enabledMcpjsonServers` addition is now in the CHANGELOG.
- **Released:** commit bf1f931 "Release mendix-agentic 2.6.0", tag `mendix-agentic--v2.6.0`, both pushed to origin (`git ls-remote --tags origin mendix-agentic--v2.6.0` shows the tag). Projects pick it up by taking 2.6.0; each one's steps are in the CHANGELOG.
