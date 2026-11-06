---
id: SPB-160
title: "Ameristar's POC test for passing an order to the page a button opens fails"
type: bug
status: done
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [ameristar]
depends_on: []
requested_by: 
---

# SPB-160 — Ameristar's POC test for passing an order to the page a button opens fails

## Context

Found on SPB-140 (2026-11-04). In Ameristar's mirror, test/poc/poc.test.ts 'POC page actions > an open-page action with a parameter mapping carries the row's order to the page' fails: expected '[][]' to contain 'ord-21391204' (no effect or page shown is recorded). It fails identically on the old 1.1.0 engine and on suite 1.10.0 (spb-140-evidence/proof-tests-before.json, real-tests-after.json), and SPB-126 recorded it failing on the untouched copy too, so it is Ameristar's own: the test's scope or its sample row, not the move. Decide whether to fix the test or retire it with the rest of the POC.

## Acceptance criteria

- [x] The mirror's sample data uses only roles the app has (no RoleA/RoleB in fixtures, tests, layouts or docs)
- [x] `test/poc` passes (was 1 failed / 11 passed)
- [x] The POC test also passes inside `npm run nightly`

## Notes

## Notes

From SPB-140's fresh-context review (2026-11-04): the cause reaches past the test. The test signs in as `RoleA`, but `fixtures/data/gates.json` allows `btnOpenAndLock` only for `Operations`; the app's roles are `Administrator`, `ConfigurationAdmin`, `Operations` (`fixtures/data/roles.ts`). `fixtures/data/sample.json` also sets `"defaultRole": "RoleA"` at the top (line 4) and on pages (lines 4909, 4921), so the mirror shows those pages as a role that doesn't exist and every role-gated action there does nothing. Fix the sample data's default role, not just the test.

SPB-164 (2026-11-05): `test/poc/poc.test.ts` is now listed at the nightly size in the copy's `test/sizes.json`; the real nightly job's run (`reviews/spb-164-evidence/real-nightly-2-run.txt`) fails only on this test.

SPB-177 (2026-11-05): the real Ameristar mirror's `test/sizes.json` puts `test/poc/poc.test.ts` at nightly, so it now runs (and fails) only in `npm run nightly`, which is off; the quick and background checks don't run it.

Evidence 2026-11-05: RoleA->Operations, RoleB->ConfigurationAdmin in sample-parts (merge re-run, `sample-merge --check` up to date); poc.test.ts signs in as Operations. Before: 1 failed | 11 passed (`expected '[][]' to contain 'ord-21391204'`); after: 12 passed (planning/reviews/spb-160-evidence/). Nightly: poc 12 tests pass; nightly overall FAIL only on suite test P3/pull-offline timing (22s vs 20s; passes alone) - filed separately. Fresh-context review found the header menu (src/layouts/navigation.ts) and docs/poc-build-guide.md still named RoleA/RoleB; fixed in mirror d3699a0 (poc 12/12 after). Mirror commits 5606175, d3699a0, pushed.
