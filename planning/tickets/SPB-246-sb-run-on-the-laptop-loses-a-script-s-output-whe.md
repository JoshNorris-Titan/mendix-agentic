---
id: SPB-246
title: "sb-run on the laptop loses a script's output when the script throws"
type: bug
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [laptop, tools]
depends_on: []
requested_by: 
---

# SPB-246 — sb-run on the laptop loses a script's output when the script throws

## Context

From SPB-200 (2026-12-21). The laptop's sb-run.ps1 marks a script finished only on the line after the script, so a script that throws never writes the marker; sb-run then waits for its own deadline and deletes the log (12-11's 'timed out at 9 min with no output'). It should write the marker and keep the output in a finally. Reproduced without Studio Pro: planning/reviews/SPB-200-evidence/script-failure-repro.txt.

## Acceptance criteria

- [ ] 

## Notes

2026-12-22: cancelled. Josh asked to drop the three follow-ups filed from wave 7; not started.
