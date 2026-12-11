---
id: SPB-130
title: "prove-module-pace.mjs still reads the old spb-box token path, failing SPB-090's guard test on main"
type: bug
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [planning-tools]
depends_on: []
requested_by: 
---

# SPB-130 — prove-module-pace.mjs still reads the old spb-box token path, failing SPB-090's guard test on main

## Context

Found closing SPB-090 (2026-12-11): planning/tools/prove-module-pace.mjs:30 (added by SPB-098, commit 3d2147a, merged after SPB-090) reads %LOCALAPPDATA%\spb-box\<app>.model-token. planning/tools/apps.test.mjs's test 'SPB-090: no script hard-codes the old %LOCALAPPDATA%\spb-box token path' flags that line (its rule was applied to the line by hand; the test file itself was not run), so it should fail on main; the release's full suite ran the plugin's tests only. Point it at apps.mjs planToken / the suite's reader.

## Acceptance criteria

- [x] prove-module-pace.mjs reads the token through the suite's reader
- [x] `node --test planning/tools/apps.test.mjs` passes on main (output in Notes)

## Notes

- 2026-12-11: prove-module-pace.mjs now uses apps.mjs's loadApps() and planToken() like prove-restructure.mjs (also expands the throwaway's ~/ mpr, which the old direct read left relative). Fresh no-context reviewer: no blocker; one lost edge (--mpr can't rescue a missing USERPROFILE), not worth changing.
- Evidence: planning/reviews/SPB-130-evidence/planning-tools-tests.txt — all planning/tools tests 33/33 pass, including "SPB-090: no script hard-codes the old %LOCALAPPDATA%\spb-box token path" and the SPB-100 apps.json test (both failed before).
