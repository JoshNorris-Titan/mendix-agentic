---
id: SPB-216
title: "Studio Pro 11.17 and 11.15 on studio-box-2 point at JDKs that aren't installed"
type: bug
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-216 — Studio Pro 11.17 and 11.15 on studio-box-2 point at JDKs that aren't installed

## Context

From SPB-121 (2026-12-18). In %LOCALAPPDATA%\Mendix\Settings.sqlite on studio-box-2, the 11.17.0 and 11.15.0 rows' JdkLocations name jdk-21.0.5.11-hotspot and jdk-25.0.5.8-hotspot; installed are jdk-21.0.13.10002-hotspot and jdk-25.0.5.10002-hotspot. That is the likely cause of spb-072-proof's 'contains errors' Run refusal (mx check finds 0 errors) and may give Ameristar Orion X and Talon Scheduler CE6208 too. 11.15 is shared with Ameristar and Talon, so changing it needs Josh's OK. SPB-202 made the same fix for 11.12.2. studio-box-1 probably has the same.

## Acceptance criteria

- [ ] With Josh's OK, 11.17.0's and 11.15.0's Java21/Java25 JdkLocations on studio-box-2 point at installed JDKs (Settings.sqlite backed up first)
- [ ] spb-072-proof runs in 11.17 with no CE6208/CE9803, or the remaining errors are listed
- [ ] studio-box-1 is checked the same way, or the ticket says why it couldn't be

## Notes
