---
id: SPB-264
title: Try every read action with a real token on Titan Time
type: spike
status: backlog
priority: P2
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: [SPB-191]
requested_by: 
---

# SPB-264 — Try every read action with a real token on Titan Time

## Context

The plan rests on Mendix's docs, which disagree in places (which scopes cover building, for one). Before building, find out what a token on Josh's account can reach on Titan Time.

## Acceptance criteria

- [ ] Each read action in the plan has a recorded result on Titan Time: works, refused (with the status), or not available
- [ ] Josh's permissions per environment are listed: API Access, Transport Rights, Backups Access, Manage Permissions, and whether he is the Technical Contact
- [ ] The scope list Josh should tick is confirmed against the token page
- [ ] It is known whether audit logs, the Catalog and category reads work without a Mendix Admin
- [ ] Nothing was changed in Mendix, and no token or secret value is in the notes

## Notes

- Needs Josh: create the Titan Time token and save it to a file on the machine, never in chat. Scopes are listed in the plan page.
- Mendix keeps API Access off for Production by default, because it skips two-factor sign-in. Record it; don't ask for it to be turned on yet.
