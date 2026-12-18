---
id: SPB-225
title: A hard time limit per Find-Uia search
type: spike
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-225 — A hard time limit per Find-Uia search

## Context

From SPB-118 (2026-12-18). The managed UI Automation client the scripts use has no limit we can set: a blocked window cost 138 s, and a busy WPF window gives empty answers rather than a timeout. UI Automation's COM client (UIA3) has TransactionTimeout and ConnectionTimeout; set to 3 s, FindAll failed at about 3.0 s (planning/reviews/SPB-118-evidence/hard-timeout-answer.txt, hard-timeout-spike.txt). Trigger: a real slow query seen again on 11.17, or SPB-224's fix needing it.

## Acceptance criteria

- [ ] Notes say whether Find-Uia can move to the UIA3 client with a per-search limit, what it would cost (speed, differences in what it finds), and the decision
- [ ] 

## Notes
