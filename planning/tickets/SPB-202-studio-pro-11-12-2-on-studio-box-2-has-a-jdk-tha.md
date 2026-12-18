---
id: SPB-202
title: "Studio Pro 11.12.2 on studio-box-2 has a JDK that doesn't match Java 21"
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

# SPB-202 — Studio Pro 11.12.2 on studio-box-2 has a JDK that doesn't match Java 21

## Context

From SPB-190 (2026-12-17). On a proof copy of WebCoQuote's app, Studio Pro 11.12.2 reported CE6208 (the JDK in 11.12.2's preferences doesn't match the project's Java 21) and CE9803 (Java dependency sync failed), so its commit was refused by the 'project contains errors' warning. mx check found 0 errors. The preference is shared with WebCoQuote on this box, so it wasn't changed.

## Acceptance criteria

- [x] 11.12.2's JDK preference on studio-box-2 points at a Java 21 JDK, changed with Josh's OK since WebCoQuote shares it
- [x] A proof copy opened in 11.12.2 there shows no CE6208 or CE9803

## Notes
- 2026-12-18 (wave 3, Josh OK'd the change): Settings.sqlite row Version=11.12.2, key JdkLocations.Java21, was `jdk-21.0.5.11-hotspot` (not installed), now `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot` (the JDK 11.12.6 uses). Backup `%LOCALAPPDATA%\Mendix\settings-backups\Settings.sqlite.2026-12-18T14-51-43-216Z.before-spb-202.bak`. Held after Studio Pro's exit write-back. spb-190-proof (Sales.mpr, 11.12.2) opened with the 2.36.0 launcher: Errors pane 0 errors / 0 deprecations / 0 warnings, no CE6208/CE9803 (`planning/reviews/SPB-202-evidence/studio-pro-11.12.2-errors-pane.png`, `summary.txt`); closed normally. Side effect: 11.12.2's MCP port row is 7808 until WebCoQuote's next launch sets 7787.
- 2026-12-18 close-out: discovered work filed as SPB-216 to SPB-221; nothing invalidated or deferred; no decision records.
