---
id: SPB-287
title: Window-launched hands-off runs stop at the git ask prompt — and unattended-run docs say they are refused
type: bug
status: ready
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, autonomous, git]
depends_on: []
requested_by: 
---

# SPB-287 — Window-launched hands-off runs stop at the git ask prompt — and unattended-run docs say they are refused

## Context

Found by the 2.2.0 changelog review (SPB-286, 2026-11-14). The six git rules are now ask rules. A hands-off run kicked
off with `-Print` is headless, so an ask is refused (as intended). Without `-Print`, `skills/autonomous/scripts/kickoff.ps1`
(lines ~136-139) opens an ordinary interactive `claude` window: there an ask shows the approval prompt and the run waits,
so an unwatched run stalls instead of being refused. Under 2.1.0's deny rules it was refused. The docs still say hands-off
runs refuse them: `skills/studio-pro-authoring/reference/unattended-run.md` (~430-432) and the FLOOR text in
`lib/settings.mjs` (~416). The `-Print` path passes `--allowedTools 'mcp__mendix,Bash,PowerShell,...'`, which wasn't the
form used in the live proof (`--settings` with a bare allow).

## Acceptance criteria

- [ ] Decide and implement how a window-launched hands-off run treats the six (e.g. kickoff adds them as deny for that
      run via `--disallowedTools`/`--settings`, or the run notices a pending prompt and parks the ticket), with a test.
- [ ] Proven live that a `-Print` hands-off run with kickoff's real `--allowedTools` refuses one of the six.
- [ ] unattended-run.md and the FLOOR text in lib/settings.mjs say exactly what happens in each launch mode.

## Notes
