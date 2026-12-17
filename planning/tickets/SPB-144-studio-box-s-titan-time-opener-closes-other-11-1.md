---
id: SPB-144
title: "studio-box's Titan Time opener closes other 11.12.6 Studio Pros now that 11.12.6 runs side by side"
type: bug
status: in-progress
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

- [ ] The opener no longer closes another 11.12.6 Studio Pro; it opens Titan Time beside it
- [ ] It takes the 11.12.6 launch lock and the port guard (or calls the suite's launcher)
- [ ] Proven on studio-box with the throwaway open, then Titan Time opened by the task: both PROVEN
## Notes
