---
id: SPB-255
title: Studio Pro UI scripts take the machine-wide input lock shared with studio-agentic
type: task
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-255 — Studio Pro UI scripts take the machine-wide input lock shared with studio-agentic

## Context

Twin of studio-agentic **SAG-041**, from its decision `planning/decisions/2026-11-06-mouse-and-keyboard.md` (rule 4,
"One lane on the machine"), in the studio-agentic repository. Only one agent may drive the mouse and keyboard on this
machine at a time. During studio-agentic's SAG-006 spike another session was driving Studio Pro's launcher while an AI
Studio run was clicking, so both suites must take the same lock.

The lock is the named mutex **`Global\agentic-input`**, taken with `WaitOne(0)` (it gets it at once or refuses; no
waiting, no file to go stale). A dead owner leaves it abandoned, which frees it.
`%ProgramData%\agentic-input\input.lock` is an information record only (owner PID, suite, purpose, times) and is never
read to decide anything. A lock file with an owner PID and expiry was tried first and raced (two winners in 5 of 10
rounds), so it was dropped.

Without this, a hands-off run here (convert, private value, Studio Pro commit/merge, run-app, open and close) could
take the foreground or click while studio-agentic's driver is in the middle of an AI Studio step, or the other way
round.

## Acceptance criteria

- [x] `skills/autonomous/scripts/input-lock.ps1` takes the same mutex `Global\agentic-input` as studio-agentic, from a
  copy of studio-agentic's `plugins/studio-agentic/scripts/input-lock.ps1` (only the default suite name differs),
  pinned by hash in the test
- [x] Every script that drives Studio Pro (UI Automation, keys, clicks, launch, close) takes the lock before its first
  such call and refuses while another agent holds it: `ui.ps1` and `run-app-ui.ps1` take it as they load (so
  `convert-ui`, `private-value`, `sp-commit`, `sp-merge` and `run-app` hold it from their first line), `open-app.ps1`
  and `close-app.ps1` at their top, and both `Assert-Front`s check it first
- [x] Each of those scripts releases the lock in a `finally` however it ends, so a normal end isn't seen as an
  abandoned mutex ("the last job died")
- [x] A test shows the check refusing while another process holds the mutex and taking it once free
- [x] Shipped as a suite release (version bump and CHANGELOG entry) when this branch is merged

## Notes

2026-11-07, implemented on the local branch `local/sag041-input-lock` (not pushed; Josh allowed the change only on
an unpushed branch). Reworked the same day after studio-agentic's no-context review of SAG-041.

Evidence:

- `node --test plugins/mendix-agentic/test/input-lock.test.mjs`: 12 of 12 pass (round 3).
  - Static checks: the mutex name; the copied region's hash; `ui.ps1` / `run-app-ui.ps1` call `Assert-UiInputLock`
    at the top level after loading `input-lock.ps1`, and first in `Assert-Front`; every `.ps1` in
    `skills/autonomous/scripts` that drives Studio Pro (UI Automation patterns, `Invoke-Menu` / `Press` / `Set-Text` /
    clicks, keys, `SetForegroundWindow`, `CloseMainWindow`, `Start-AppInStudioPro`) takes the lock before its first
    such call and ends with `} finally { Exit-UiInputLock }`. Comments and DllImport declarations don't count.
  - Probes on test mutex names: a windowless child holds the mutex and `Assert-UiInputLock` refuses ("refused:
    another agent is using the mouse and keyboard on this machine ..."), then takes it once the child is gone; a
    failure that isn't another holder (no lock name) is reported as itself; a script that ends normally, by `exit 3`
    or by an error releases the lock (next Enter not Abandoned, record gone), while the same script without the
    `finally` leaves it abandoned.
  - No UI script is run and no Studio Pro is touched.
- Cross-suite probe on the real mutex, in studio-agentic: `planning/reviews/SAG-041-evidence/cross-suite-probe-output.txt`.
  While studio-agentic's `Enter-InputLock` holds `Global\agentic-input`: `Assert-UiInputLock` refuses, loading
  `ui.ps1` refuses, and the real `Assert-Front` called with a dummy process refuses at its first statement (foreground
  unchanged). The other way round, studio-agentic's Enter refuses while `ui.ps1` holds it; after `Exit-UiInputLock`
  studio-agentic takes it with Abandoned = False.

Why a `finally` and not a `PowerShell.Exiting` handler: the handler runs on another thread, and only the thread that
took a mutex can release it (tried: "Object synchronization method was called from an unsynchronized block of code").

Not covered (out of scope):

- Josh's own interactive launcher, `skills/open-studio-pro/scripts/open-studio-pro.ps1` (and `launch-core.ps1`'s
  `Start-AppInStudioPro` when it calls it): Josh runs it himself, at the keyboard. The hands-off launch,
  `open-app.ps1`, is gated.
- The research tools in `planning/tools/`.

`skills/open-studio-pro/scripts/revive.mjs` (round 3): its close step (`CloseMainWindow`, then `taskkill /T /F`) now
runs in one PowerShell process that loads `input-lock.ps1`, calls `Assert-UiInputLock` first and `Exit-UiInputLock` in
a `finally`. While another agent holds the lock it says "input lock held by another agent", closes nothing and exits 1.
Tests 10-12 in `test/input-lock.test.mjs` (the target is a windowless node process the test starts).

Round 3 also recopied `input-lock.ps1` from studio-agentic (hash re-pinned): Enter takes over a stale-looking hold
only after `WaitOne(0)` succeeds, so a wrong "dead thread" verdict can't wreck a live hold; Test and Exit accept only
the very lock object Enter returned and read the time limit Enter stored; an abandoned take names the dead job
(`AbandonedBy`: suite, pid, ticket, purpose from its record), so a dead mendix-agentic script isn't taken for a dead AI
Studio job.

Known limits of the static check are listed at the top of `test/input-lock.test.mjs`.

The lock object's job limit is 2 hours here, so a slow Studio Pro step isn't cut off by it.

The release step is left for the merge: bump `plugin.json` and add the CHANGELOG entry then ("What a project must do:
nothing. The Studio Pro UI scripts, open-app and close-app now refuse while another agent, including studio-agentic,
is using the mouse and keyboard, and release the lock when they end").

2026-11-07, renumbered from SPB-250 to SPB-255 (studio-agentic SAG-152). The branch was written as SPB-250, but
main has since used SPB-250 for "Open Studio Pro and set its MCP port automatically" (suite 1.24.0). The three
commits were cherry-picked onto main (after 1.24.0) on the local branch `review/input-lock`, in the worktree
`.claude/worktrees/sag152-input-lock`, with the original authorship; one more commit renames the branch's ticket file
to this one and changes every SPB-250 reference that meant the input lock to SPB-255. The old branch
`local/sag041-input-lock` is left as it was. Not merged, not pushed, no release: Josh reviews
`studio-agentic/planning/reviews/SAG-152-merge-review.md`, then merges with `git merge --no-ff review/input-lock` from
the main checkout, and the release (version bump, CHANGELOG entry) follows as a separate step.

2026-11-07, merged and released: `git merge --no-ff review/input-lock` on main = d7f8d12 (after SPB-254's merge 495e1e9). Full suite on main after the merge: 448 of 448 pass (input-lock.test.mjs included). Released in mendix-agentic 1.25.0: release commit 9e2a7e3, tag mendix-agentic--v1.25.0; `git ls-remote origin` shows main, release and the tag at 9e2a7e3. The CHANGELOG names the known limit (1.24.0's open-on-start --launch does not take the lock), filed as SPB-256. Cross-suite probe against the released files: see studio-agentic planning/reviews/SAG-152-evidence/.
