---
id: SPB-154
title: Watch the first real 11.17 session commit and push by calling Studio Pro directly (2.32.0)
type: task
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: [version-control, 11.17]
depends_on: []
requested_by: 
---

# SPB-154 — Watch the first real 11.17 session commit and push by calling Studio Pro directly (2.32.0)

## Context

From SPB-153 (2026-12-11): 2.32.0 lets Claude call vc_commit and vc_push itself on 11.17, behind the handler guard and after-vc. It was proven by running the real hooks around real calls on the Ameristar 11.17 copy, not in a Claude Code session calling the tool itself. Also seen: vc_commit took 23-28 s there, close to the connection's 30 s limit.

## Acceptance criteria

- [ ] In a real session on an 11.17 workspace (Ameristar Orion X on studio-box or a proof copy), Claude commits and pushes with execute_handler vc_commit then vc_push, not vc.mjs; the guard's "passed the suite's checks" and after-vc's "committed … / pushed …" notes show in the transcript, and git shows the commit on the server with Studio Pro's note.
- [ ] How long vc_commit took is recorded; if it timed out, what after-vc said and whether the commit landed (git log), and a ticket if the 30 s limit makes the direct route unreliable.

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
