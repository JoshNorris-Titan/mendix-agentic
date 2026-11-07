---
id: SPB-250
title: Studio Pro UI scripts take the machine-wide input lock shared with studio-agentic
type: task
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-250 — Studio Pro UI scripts take the machine-wide input lock shared with studio-agentic

## Context

Twin of studio-agentic **SAG-041**, from its decision `planning/decisions/2026-11-06-mouse-and-keyboard.md` (rule 4,
"One lane on the machine"), in the studio-agentic repository. Only one agent may drive the mouse and keyboard on this
machine at a time. During studio-agentic's SAG-006 spike another session was driving Studio Pro's launcher while an AI
Studio run was clicking, so both suites must take the same lock.

The lock is the named mutex **`Global\agentic-input`**, taken with `WaitOne(0)` (it gets it at once or refuses; no
waiting, no file to go stale). A dead or finished owner leaves it abandoned, which frees it.
`%ProgramData%\agentic-input\input.lock` is an information record only (owner PID, suite, purpose, times) and is never
read to decide anything. A lock file with an owner PID and expiry was tried first and raced (two winners in 5 of 10
rounds), so it was dropped.

Without this, a hands-off run here (convert, private value, Studio Pro commit/merge, run-app) could take the
foreground or click while studio-agentic's driver is in the middle of an AI Studio step, or the other way round.

## Acceptance criteria

- [x] `skills/autonomous/scripts/input-lock.ps1` takes the same mutex `Global\agentic-input` as studio-agentic, from a
  copy of studio-agentic's `plugins/studio-agentic/scripts/input-lock.ps1` (only the default suite name differs)
- [x] Both `Assert-Front` functions (`ui.ps1`, `run-app-ui.ps1`) take the lock as their first statement and refuse
  while another agent holds it; every click and key in the UI scripts comes after an `Assert-Front`
- [x] A test shows the check refusing while another process holds the mutex and taking it once free
- [ ] Shipped as a suite release (version bump and CHANGELOG entry) when this branch is merged

## Notes

2026-11-07, implemented on the local branch `local/sag041-input-lock` (not pushed; Josh allowed the change only on
an unpushed branch). Evidence:

- `node --test plugins/mendix-agentic/test/input-lock.test.mjs`: 3 of 3 pass. It checks the mutex name, that
  both `Assert-Front`s call `Assert-UiInputLock` first, that every `.ps1` in `skills/autonomous/scripts` that clicks
  or presses keys loads `ui.ps1` or `run-app-ui.ps1`, and the probe: a windowless child holds a test mutex,
  `Assert-UiInputLock` refuses ("refused: another agent is using the mouse and keyboard on this machine ..."), and
  takes it once the child is gone. No UI script is run and no Studio Pro is touched.
- Cross-suite probe on the real mutex, in studio-agentic: `planning/reviews/SAG-041-evidence/cross-suite-probe-output.txt`.
  studio-agentic's `Enter-InputLock` holds `Global\agentic-input`, this suite's `Assert-UiInputLock` refuses; and the
  other way round.

How it behaves: the first `Assert-Front` in a script takes the lock and the script holds it until its process exits
(these scripts are one-shot, so the process is the job). Windows then marks it abandoned or drops it, and the next taker
gets it. The lock object's job limit is 2 hours here, so a slow Studio Pro step isn't cut off by it.

Not covered: the Studio Pro launcher (`skills/open-studio-pro`), which Josh runs himself, and the research tools in
`planning/tools/`. UI Automation pattern calls (`Invoke`, `SetValue`, menu `Expand`) don't go through `Assert-Front`,
so they don't take the lock; they move no mouse and press no key, but they can open menus and dialogs.

The release step is left for the merge: bump `plugin.json` and add the CHANGELOG entry then ("What a project must do:
nothing. The Studio Pro UI scripts now refuse while another agent, including studio-agentic, is using the mouse and
keyboard").
