---
id: SPB-270
title: "style-reach: close its known misses (comment markers, moved braces, strings, @extend)"
type: story
status: backlog
priority: P3
epic: SPB-265
estimate: M
assignee: josh
labels: [gates]
depends_on: []
requested_by: 
---

# SPB-270 — style-reach: close its known misses (comment markers, moved braces, strings, @extend)

## Context

Gate 5's style-reach.mjs may miss a whole rule commented out or in with the markers on their own lines, a closing brace moved (rules re-parented), braces inside strings or url(...), and @extend; it can name an @use/@forward line twice. Each is listed as 'check by eye' today (SPB-267 review).

## Acceptance criteria

- [ ] Each listed miss has a fixture test in six-gates.test.mjs that reports the reached pages (or an EVERYWHERE line).
- [ ] The 'check by eye' list in style-reach.mjs and gate-5-prove/SKILL.md shrinks to what is still unfixed.

## Notes
