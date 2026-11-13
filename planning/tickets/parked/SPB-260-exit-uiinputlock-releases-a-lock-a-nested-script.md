---
id: SPB-260
title: Exit-UiInputLock releases a lock a nested script did not take
type: bug
status: ready
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-260 — Exit-UiInputLock releases a lock a nested script did not take

## Context

Found by the no-context review of the mendix-agentic **1.25.0** release (2026-11-07, SPB-255's input lock).
`skills/autonomous/scripts/input-lock.ps1:161-181`: `Assert-UiInputLock` reuses `$global:AgenticUiInputLock` when it is
already held, and `Exit-UiInputLock` releases whatever that global holds. When UI scripts nest in one PowerShell process
(one script dot-sources or calls another that also asserts and exits), the inner script's `finally` releases the lock
the outer script took, and the outer script carries on driving the mouse and keyboard without it. Another agent can then
take the lock mid-step.

## Acceptance criteria

- [ ] Only the script that took the lock releases it: a depth count, or a token returned by `Assert-UiInputLock` and
      passed to `Exit-UiInputLock`; an inner script's exit leaves the outer script's lock held.
- [ ] A nested-script test: an outer script takes the lock, calls an inner script that asserts and exits it, and the
      lock is still held (another process is refused) until the outer script exits.
- [ ] The copy pinned by hash in the tests and studio-agentic's original are kept in step (twin filed or change ported).
- [ ] Ships in a mendix-agentic release with a CHANGELOG entry; `node --test` passes.

## Notes

Source: no-context review of the 1.25.0 release, 2026-11-07. Related: SPB-255, SPB-259, SPB-261.
