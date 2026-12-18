---
id: SPB-216
title: "Studio Pro 11.17 and 11.15 on studio-box-2 point at JDKs that aren't installed"
type: bug
status: done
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

- [x] With Josh's OK, 11.17.0's and 11.15.0's Java21/Java25 JdkLocations on studio-box-2 point at installed JDKs (Settings.sqlite backed up first)
- [x] spb-072-proof runs in 11.17 with no CE6208/CE9803, or the remaining errors are listed
- [x] studio-box-1 is checked the same way, or the ticket says why it couldn't be

## Notes

2026-12-18, wave 4, Josh's OK given in session ("yes go ahead with all three"). Evidence: planning/reviews/SPB-216-evidence/ (summary.txt, box2-settings-change.txt, box1-check.txt, studio-pro-11.17-errors-*.png).
- Box 2: no 11.15/11.17 Studio Pro running; Settings.sqlite backed up as C:\Users\josh52\AppData\Local\Mendix\Settings.sqlite.2026-12-18T19-16-34-865Z.before-spb-216.bak. 11.17.0 and 11.15.0 Java21/Java25 JdkLocations now C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot and jdk-25.0.5.10002-hotspot (both run: Temurin 21.0.13.1+2, 25.0.5.1+2); held after Studio Pro's exit write-back.
- spb-072-proof in 11.17 (open-app.ps1 -App ameristar-1117, pid 18676, closed normally): Errors pane 1 error, 1 deprecation, 148 warnings; no CE6208, no CE9803. Remaining error CE7159: private constants Core.CONST_TestAccountPassword and UnitTesting.RemoteApiPassword need values in the Default configuration (SPB-125's subject). Java dependency sync now runs: 51 staged vendorlib jar updates (AWS SDK 2.60.4 -> 2.61.3) left uncommitted in the proof copy.
- Box 1 (through the laptop, read-only): 11.15, 11.17 and 11.12.x rows already name the installed JDKs (jdk-21.0.5.11, jdk-25.0.5.8, both run); nothing changed.

