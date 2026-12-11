---
id: SPB-100
title: "apps.json points the throwaway at the laptop path, not studio-box's"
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

# SPB-100 — apps.json points the throwaway at the laptop path, not studio-box's

## Context

From SPB-053/054 (2026-12-10): planning/tools/apps.json has the throwaway at C:/Users/Josh/Mendix/spb-throwaway; on studio-box it is at C:/Users/josh52/Mendix/spb-throwaway, so the proof scripts needed --mpr. Let apps.json hold a per-machine path or find the throwaway.

## Acceptance criteria

- [x] apps.json holds the throwaway as `~/Mendix/spb-throwaway/...`, resolved per machine from USERPROFILE
- [x] open-app.ps1 and the prove and probe scripts find it on studio-box and on the laptop without `--mpr`
- [x] A USERPROFILE that isn't a full path is refused; CLAUDE.md names the path on each machine

## Notes

- Evidence (criteria 1, 2): \`planning/reviews/SPB-100-evidence/dry-run.txt\` (studio-box, user josh52): apps.json line 6 "~/Mendix/spb-throwaway/SPB Throwaway.mpr"; loadApps() resolves C:\Users\josh52\Mendix\spb-throwaway\SPB Throwaway.mpr (exists), and as the laptop C:\Users\Josh\Mendix\...; open-app.ps1 -App throwaway -WhatIf would start that path; tests 4/4 and 2/2.
- Evidence (criterion 3): `round3-apps-tests.txt` 7/7, `round3-open-app-tests.txt` 19/19, `round3-probe-apps.txt`; SPB-094's probe case 2 (USERPROFILE 'C:rel' refused). CLAUDE.md's throwaway paragraph names both paths (SPB-100). Planning-repo only. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Left: other proof entries in apps.json (e.g. spb-throwaway-1117, line 73) are still absolute: SPB-122.
