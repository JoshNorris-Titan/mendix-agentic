---
id: SPB-259
title: Prove and support Studio Pro 11.16.0, 11.16.1 and 11.17.1
type: story
status: backlog
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: [SPB-256]
requested_by: 
---

# SPB-259 — Prove and support Studio Pro 11.16.0, 11.16.1 and 11.17.1

## Context

11.16 sits between the old document tools (11.15) and the script tool (11.17), and nobody has looked at which it has. 11.17.1 is
a small patch of a proven version, but today the suite treats it as unknown.

## Acceptance criteria

- [ ] All three have a full `prove-version.mjs` run, including the hands-off ticket, and a table row that matches it.
- [ ] If 11.16's connection is a third kind, the read client, hooks and `mf-build` handle it, with fixtures from the live answers.
- [ ] Every failure is fixed, or is a named limit with what to do instead. Released.

## Notes

- 11.16.0 added a tool permission page and a commit pre-check for missing unit files. Either could show a window that holds up a call.
- If 11.16 does turn out to be a third kind, this grows to L: split it.
