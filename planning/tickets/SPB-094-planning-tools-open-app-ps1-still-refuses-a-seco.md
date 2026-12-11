---
id: SPB-094
title: planning/tools/open-app.ps1 still refuses a second Studio Pro of the version on 11.17
type: chore
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-094 — planning/tools/open-app.ps1 still refuses a second Studio Pro of the version on 11.17

## Context

From SPB-049 (2026-12-10): the suite's launchers allow two 11.17.0 Studio Pros side by side with the launch lock and port guard, but the planning opener keeps its own same-version refusal. Make it use the suite's launch-core (or match it).

## Acceptance criteria

- [x] `planning/tools/open-app.ps1` takes the side-by-side answer from the suite (launch.mjs SIDE_BY_SIDE_VERSIONS) and holds the version's launch lock, so a second 11.17.0 is not refused
- [x] On other versions it still refuses a second Studio Pro of the version
- [x] Its open checks are the suite's (launch-core Get-OpenProblems, launch.mjs machineProblems), run before and again inside the launch lock, with tests; CLAUDE.md says so

## Notes

- Evidence (criteria 1, 2): `planning/reviews/SPB-094-evidence/dry-runs.txt` (studio-box, 11.12.6 and 11.15 open, real process list): throwaway as 11.12.6 "REFUSE A Studio Pro 11.12.6 is already open", exit 1; the same .mpr as an 11.17.0 entry "side by side ... the launch holds the version's launch lock and the port guard", exit 0; SIDE_BY_SIDE_VERSIONS ["11.17.0"]; open-app.test.mjs 2/2.
- Evidence (criterion 3): `round3-open-app-tests.txt` 20/20, `planning-tests-full.txt` 20/20; `round3-probe-open-app.txt` (path with spaces and an apostrophe works; USERPROFILE 'C:rel' refused). CLAUDE.md's throwaway paragraph lists the shared checks and 11.17 side by side. Planning-repo only (CHANGELOG 2.27.0 Docs: "SPB-094 and SPB-100 changed only the planning repo's tools"). Reviewer E full range, round 3 merged, tests on main 110/110. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Left: an apps.json entry with no mpr prints an error and exits 0 (probe case 4), and the side-by-side test doesn't cover open-app.ps1: SPB-122.
