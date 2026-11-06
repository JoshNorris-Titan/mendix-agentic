---
id: SPB-130
title: Undoing a screen edit keeps grid styling, and the screen check sees links in text and field actions
type: story
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-112]
requested_by: 
---

# SPB-130 — Undoing a screen edit keeps grid styling, and the screen check sees links in text and field actions

## Context

Split from SPB-112's sort (rows rp1, rp2). page-guard revert does a whole-page root replace, which drops Data grid 2 design properties; Titan's old ledger undid only the touched pointers. page-facts misses attributes inside text-template parameters and on-change/on-enter/on-leave actions and editability conditions. Prove both on the throwaway app.

## Acceptance criteria

- [ ] 

## Notes
