---
id: SPB-276
title: "Input-lock test: narrow the PostMessage scan"
type: chore
status: backlog
priority: P3
epic: SPB-265
estimate: S
assignee: josh
labels: [gates]
depends_on: []
requested_by: 
---

# SPB-276 — Input-lock test: narrow the PostMessage scan

## Context

The SPB-258 input-lock test flags any postMessage( call case-insensitively, so the browser's window.postMessage looks like Win32 PostMessage; the Gate 1 page had to call it as w.postMessage.call(w, ...) to pass (SPB-266).

## Acceptance criteria

- [ ] The input-lock scan matches only the Win32 PostMessage form (case-sensitive or by import).
- [ ] The Gate 1 page calls postMessage normally and the test still passes.

## Notes
