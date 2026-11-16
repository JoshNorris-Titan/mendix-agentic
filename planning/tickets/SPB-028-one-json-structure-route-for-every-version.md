---
id: SPB-028
title: One JSON structure route for every version
type: story
status: backlog
priority: P1
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, integrations]
depends_on: [SPB-027]
requested_by: 
---

# SPB-028 — One JSON structure route for every version

## Context

Build the one way the suite makes a JSON structure, picked from SPB-027's findings, and use it on every version, 11.15 included (parity rule on SPB-026).

## Acceptance criteria

- [ ] The chosen route, and why the others were rejected, recorded in Notes with SPB-027 evidence
- [ ] If the route needs a script (e.g. sample → element tree), it ships in the suite with unit tests, and it runs the same on all three versions
- [ ] Every extra the route adds (element preview, read-back check of the tree, explicit types) is used on 11.15 too, or Notes show with evidence that 11.15 doesn't need it
- [ ] The same sample made by the route on 11.12.6, 11.12.2 and 11.15.0 reads back with the same element tree, and `ped_check_errors` is clean on each
- [ ] `integrations.md` has a per-version route table that lists 11.15 explicitly

## Notes

From SPB-027: on 11.12.x MCP can't create, read, change or error-check a JSON structure (read says "Unknown document type"), so every JSON step there, reads included, goes through the model service, and `mx check` is the error check. The route needs the app opened with a `modelPort`. After an MCP module create, look the module up again for up to 10 s (11.12.2). Studio Pro's tree rules and generator helpers: `tested-limits.md` and `probe-json-structures.mjs`. Open choice: generate the tree everywhere, or on 11.15 create over MCP and read back through the model service.
