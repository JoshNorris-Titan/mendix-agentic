---
id: SPB-221
title: "Hubspot POC's workspace doctor warns its main checkout folder is missing"
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-221 — Hubspot POC's workspace doctor warns its main checkout folder is missing

## Context

From SPB-197 (2026-12-18). On the laptop, the workspace doctor in C:\Users\Josh\Mendix\Hubspot POC warns that its main checkout folder is missing. Either the workspace's mendix-project.json is stale or the checkout moved.

## Acceptance criteria

- [x] The cause is written in Notes
- [x] The doctor in Hubspot POC shows no missing-checkout warning, or the workspace is noted as retired
## Notes

2026-12-18, wave 4. Evidence: planning/reviews/SPB-221-evidence/hubspot-poc.txt.
- Cause: not a stale config or a moved checkout. The new-app starter stopped at step 1 on 2026-12-09 (work/setup.md "waiting for the checkout", "No Mendix app in main\ yet"); mendix-project.json has checkout "main" and mpr ""; no main\ folder and no Hubspot .mpr anywhere on the laptop or either box. The warning was correct.
- Josh chose to retire it (2026-12-18, "retire Hubspot POC and archive it"). RETIRED.md added and committed with the pending suite bump (4c7f032, pushed to JoshNorris-Titan/hubspot-poc from box 2 via a bundle, as the laptop has no GitHub sign-in over SSH; ls-remote main = 4c7f032). Workspace moved with the clean skill's move.ps1 (Workflow app, git links, Claude project dirs, accounts.json kept in step) to C:\Users\Josh\Documents\Titan\_archive\2026\Hubspot POC; log C:\Users\Josh\Consuela\logs\retire-2026-12-18.log. The GitHub repo JoshNorris-Titan/hubspot-poc was then archived too, at Josh's request (gh repo archive; isArchived true).
- Follow-up: SPB-229 (doctor says "app not created yet" for a new-app workspace waiting for its checkout).

