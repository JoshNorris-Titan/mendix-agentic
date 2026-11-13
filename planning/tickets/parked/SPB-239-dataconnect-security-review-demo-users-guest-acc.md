---
id: SPB-239
title: DataConnect security review — demo users, guest access, strict mode, open access rules
type: spike
status: backlog
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [dataconnect]
depends_on: []
requested_by: 
---

# SPB-239 — DataConnect security review — demo users, guest access, strict mode, open access rules

## Context

Filed from SPB-238 (Josh, 2026-11-06). DataConnect's first full lint run on the suite found security states that were accepted in its lint register only as open, not as right: SEC003 demo users on at Production level, SEC004 guest access on, SEC005 strict mode off, plus SEC001 (1), SEC008 (4) and CONV007 (45) access-rule rows (see C:\Users\Josh\Mendix\DataConnect\docs\lint-register.md, rows marked Open). DataConnect is embedded in other apps (Purchasing, ...), so any security change reaches every consumer. If nobody reviews them, the register keeps them accepted indefinitely and lint stays silent about them. Same shape as WebCoQuote's SPB-180.

## Acceptance criteria

- [ ] Each "Open" row in DataConnect's lint register (SEC003, SEC004, SEC005, SEC001, SEC008, CONV007) has Josh's decision: right as it is (reason rewritten to say why), or a fix handed to Josh with its blast radius on the apps that embed DataConnect
- [ ] No register row still reads "Open for Josh"
- [ ] A full-mode lint run after the decisions passes `lint-register.mjs --output` with every finding accepted

## Notes
