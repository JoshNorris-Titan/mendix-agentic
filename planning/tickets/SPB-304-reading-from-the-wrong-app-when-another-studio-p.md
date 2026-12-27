---
id: SPB-304
title: Reading from the wrong app when another Studio Pro holds the port
type: bug
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-304 — Reading from the wrong app when another Studio Pro holds the port

## Context

SPB-260 closed the write side: a launch on a taken port is refused, and a session's write to another app is refused. Reads aren't checked. When Studio Pro is opened by hand on a taken port (it may then pick another one itself, says Mendix's 11.13.0 note), a session reads the other app's model without being told. The launcher's port check also looks at IPv4 only.

## Acceptance criteria

- [ ] A session whose connection answers for another app is told so before it relies on a read, on 11.12 and on 11.13 or later
- [ ] The port check also sees a listener on IPv6
- [ ] Tested with two apps; an ordinary session isn't slowed noticeably

## Notes
