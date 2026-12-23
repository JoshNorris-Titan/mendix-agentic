---
id: SPB-273
title: An open Windows prompt stops the suite driving Studio Pro and the reason is lost
type: bug
status: done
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

- [x] When another window keeps the front, `run-app.ps1 -Action start` and `-Action stop` print one `FAILED:` or
      `BLOCKED-BY-PROMPT:` line naming that window (process, title, class) and exit non-zero
- [x] Every `Fail` inside `Test-StopEnabled` prints its message, for start and for stop, with a test for each
- [x] Both `Assert-Front`s (`run-app-ui.ps1`, `ui.ps1`) report a Windows prompt as its own result, and saving and
      version control pass that reason on
- [x] An open Windows prompt is reported before any build work starts
- [x] A hands-off run parks the ticket with that reason and doesn't keep retrying
- [x] Only Java or Node under Program Files can be allowed by Claude; anything else is refused and left for Josh
- [x] A program set up beforehand starts with no question
- [x] studio-box-2 is set up with the list Josh approves
- [x] Released, with the changelog and docs updated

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

**Evidence (2026-12-22, studio-box-2)**
- *The blocked front is named, start and stop; every `Fail` prints:* `test/windows-prompt.test.mjs` runs `run-app.ps1` itself with a
  stand-in Studio Pro, 8 failures x start and stop, one `FAILED:` line each. With the old `Write-Output` line put back, it fails.
- *Real question:* `planning/reviews/spb-273-evidence/live.txt` (script `live.ps1`): `check` and the suite's own `Assert-Front` both
  named the program Windows asked about; `allow-windows-prompt.ps1` pressed Allow and the rule read Allow; everything it made was removed.
- *Both `Assert-Front`s, saving, version control:* same test file (`sp-merge.ps1`, `sp-commit.ps1`, `save-app.ps1`, `vc.mjs`'s match).
- *Before work starts:* session start, `workspace-doctor.mjs` and `kickoff.ps1`; the first was also run with a real question open.
- *A hands-off run parks:* `kickoff.ps1` refuses a new ticket (tested); parking later is an instruction in `reference/run.md`.
- *Set up beforehand:* `live.txt`: a program set up first listened and no question came.
- *Released:* 2.45.0; `main`, `release` and the tag are all 5c6fc2f0. Tests: suite 1241 pass, 6 skipped (no Playwright here), 0 fail;
  `screen-demo-live` 27 pass; starter and `planning/tools` 85 pass.
- *Reviews:* two fresh ones, 8 and 3 findings, all fixed.
- *Not tried:* the real start of a real app with a question open (it would have run Titan Time), a screen scaled above 100%, and a public network.
- *studio-box-2 set up:* Josh approved the three Java programs on 2026-12-22 (JDK 21 `java.exe`, JDK 25 `java.exe` and `javaw.exe`).
  `windows-prompt.ps1 -Action set-up` printed `allowed:` for each, exit 0; the firewall reads back three enabled inbound Allow rules
  (Domain, Private) named `mendix-agentic <path>`, and `-Action rules` says Windows has no question left to ask on private networks.
  JDK 21 `javaw.exe` stays blocked.
- studio-box-1 needs its own list, from a session there once it has 2.45.0 or later.
