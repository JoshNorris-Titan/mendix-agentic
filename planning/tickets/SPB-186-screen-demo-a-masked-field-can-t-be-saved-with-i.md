---
id: SPB-186
title: "screen-demo — a masked field can't be saved with its mask"
type: bug
status: cancelled
priority: P3
epic: SPB-189
estimate: S
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-186 — screen-demo — a masked field can't be saved with its mask

## Context

From SPB-171 (2026-12-15): masks now rewrite editable input values on screen. If a demo appends text into a masked field instead of clearing it first, the masked value could be saved on a dev change account. Rare (the helpers clear before typing).

## Acceptance criteria

- [ ] Typing into a masked field restores its real value first, or the save of a masked value is refused, shown by a fixture test

## Notes

Cancelled 2026-12-16: Josh dropped all the remaining screen-demo tickets ("Drop all of those screen demo tickets").
