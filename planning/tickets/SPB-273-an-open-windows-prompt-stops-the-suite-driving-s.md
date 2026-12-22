---
id: SPB-273
title: An open Windows prompt stops the suite driving Studio Pro and the reason is lost
type: bug
status: in-progress
priority: P1
epic: 
estimate: M
assignee: josh
labels: [autonomous, run-app]
depends_on: []
requested_by: Titan Time session on studio-box-1
---

# SPB-273 — An open Windows prompt stops the suite driving Studio Pro and the reason is lost

## Context

On 2026-12-22 a Titan Time session on studio-box-1 couldn't start the app to test a finished change (suite 2.34.2,
Studio Pro 11.12.6). A Windows firewall question ("Do you want to allow public and private networks to access this
app?", OpenJDK Platform binary) was open, so Studio Pro couldn't be brought to the front, and 11.12 starts the app only
through its Run menu. `run-app.ps1` exited 1 and printed nothing, so it took three tries, a trace and a screenshot to
find out, and Josh was first told the wrong cause (low memory). One unanswered question from any program can hold up
every project on the machine.

## Acceptance criteria

- [ ] When another window keeps the front, `run-app.ps1 -Action start` and `-Action stop` print one `FAILED:` or
      `BLOCKED-BY-PROMPT:` line naming that window (process, title, class) and exit non-zero
- [ ] Every `Fail` inside `Test-StopEnabled` prints its message, for start and for stop, with a test for each
- [ ] Both `Assert-Front`s (`run-app-ui.ps1`, `ui.ps1`) report a Windows prompt as its own result, and saving and
      version control pass that reason on
- [ ] An open Windows prompt is reported before any build work starts
- [ ] A hands-off run parks the ticket with that reason and doesn't keep retrying
- [ ] Prevention and who answers a prompt work as Josh chose at Gate 1 (criteria to be made exact then)
- [ ] Released, with the changelog and docs updated

## Notes

- Source: `C:\Users\josh52\Downloads\mendix-agentic-windows-prompt-blocks-studio-pro.md` (on studio-box-2).
- Gate 1 page: `planning/reviews/spb-273-gate-1.html`.
- Checked 2026-12-22 on studio-box-2, by reading the current code: both faults are still there. `Fail` (`run-app.ps1:19`)
  uses `Write-Output`, and `Test-StopEnabled` is called inside conditions at lines 99, 104 and 140.
- Reproduced in a five-line script: `Write-Output` then `exit 1` in a function called from an `if` prints nothing;
  `[Console]::Out.WriteLine` prints the line. Both exit 1. The only other `Fail` in the suite's own scripts
  (`sp-merge.ps1`) already writes to the error stream, so it doesn't have this fault.
- studio-box-2 has an inbound Block rule (Private) for `jdk-21.0.13.10002-hotspot\bin\javaw.exe`, and no rule for
  JDK 25. The Node of each installed Studio Pro already has an Allow rule.
- Not checked: studio-box-1 itself (SSH from studio-box-2 is refused: permission denied), which program raised the
  prompt, and whether it comes back after Cancel.
- The handoff says the suite must not press Allow or Cancel. Josh told Claude on 2026-12-09 to press Allow without asking.
  Gate 1 asks which holds.
- **Gate 1 approved 2026-12-22** with the recommended answers: (1) set it up once per machine, after Josh approves the exact
  list; (2) Claude presses Allow for Java and Node only, anything else waits for Josh.
