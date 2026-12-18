---
id: SPB-144
title: "studio-box's Titan Time opener closes other 11.12.6 Studio Pros now that 11.12.6 runs side by side"
type: bug
status: in-review
priority: P2
epic: 
estimate: S
assignee: josh
labels: [studio-box, launch, 11.12]
depends_on: []
requested_by: 
---

# SPB-144 — studio-box's Titan Time opener closes other 11.12.6 Studio Pros now that 11.12.6 runs side by side

## Context

From SPB-093's review (2026-12-11): C:\Users\josh52\open-1112.ps1 (task 'Open Studio Pro (Titan Time)', runs at sign-in) CloseMainWindow()s every other 11.12.6 Studio Pro before opening Titan Time on 7782, and writes the port with sp1112-port.mjs without the version's launch lock or port guard. With 11.12.6 side by side (SPB-093), a throwaway or Brookfield session's Studio Pro would be closed from under it, and a suite launch holding the port guard at that moment can lose its port. Make the opener use the suite's launcher (open-app.ps1 / launch lock and port guard) and open beside other 11.12.6 Studio Pros instead of closing them.

## Acceptance criteria

- [x] The opener no longer closes another 11.12.6 Studio Pro; it opens Titan Time beside it
- [x] It takes the 11.12.6 launch lock and the port guard (or calls the suite's launcher)
- [x] Proven on studio-box with the throwaway open, then Titan Time opened by the task: both PROVEN
## Notes
- 2026-12-17 (merged 72b64d7): AC1/AC2 — `planning/tools/studio-box/open-1112.ps1` (installed by `install.ps1` as `C:\Users\josh52\open-1112.ps1`) runs the installed suite's `open-studio-pro.ps1`, which takes 11.12.6's launch lock and port guard and opens side by side; the opener can't close a Studio Pro. Tests: `planning/tools/studio-box.test.mjs` (fails on the old opener: `old-opener-with-another-open.txt`, `review2-new-tests-on-a1a96b7.txt`).
- AC3 — `SPB-144-evidence/live-proof.txt`, "Second run": the throwaway opened by its own task beside Titan Time; Titan Time closed normally (no prompt) and reopened by "Open Studio Pro (Titan Time)" beside the throwaway; which-app.mjs PROVEN for both together (Titan Time pid 3396 on 7782, throwaway pid 2192 on 7796); only the throwaway closed. The first run stopped when an agent-opened (elevated) throwaway blocked the normal-level task, as designed: SPB-206. Install output: old opener backed up as `open-1112.ps1.before-20261217-175556-683.bak`, both tasks PT15M -> PT1H.
- Review: three rounds; orchestrator re-ran the opener probes (`orchestrator-recheck-round3.txt`). studio-box-1 still has the old opener: after pulling, run `powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\planning\tools\studio-box\install.ps1"`. Follow-ups: SPB-204, SPB-206.
