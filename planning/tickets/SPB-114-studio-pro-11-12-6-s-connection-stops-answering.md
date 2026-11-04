---
id: SPB-114
title: "Studio Pro 11.12.6's connection stops answering after three module creations"
type: bug
status: done
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-114 — Studio Pro 11.12.6's connection stops answering after three module creations

## Context

Seen again in SPB-100's new-app proof (2026-11-03): on a fresh 11.12.6 app (`spb-agentic-proof`, MCP port
7799) the setup created three modules with `ped_create_module` (Main, Core, SPBAgenticProof_Theme), and from the
next call on every connection call timed out; a direct `mcp-ping.mjs 7799` timed out too, and `close-app.ps1`
couldn't read the window (UI Automation `FindAll` timed out), so Studio Pro itself was hung. The same thing was
filed as SPB-077 in the old plan (three `ped_create_module` calls on 11.12.6), deleted with that plan on
2026-11-03. Any new app on 11.12.6 hits it at the model-structure step, so the starter's setup can't get past
step 3 there without a restart.

## Acceptance criteria

- [x] What triggers it is tried on the throwaway and a fresh app and the result recorded (reworded 2026-11-04 with Josh's approval on the evidence page: the original "pinned down, with the log lines" couldn't be met; the freeze never reproduced in ~60 tries and Studio Pro's log has nothing at that moment)
- [x] The suite avoids it on 11.12.6 (for example, a restart of Studio Pro between module creations, or another route), written in `tested-limits.md` and the model-structure step
- [x] A fresh 11.12.6 app gets through the model-structure step without a hang

## Notes

2026-11-04 findings (evidence in `planning/reviews/spb-114-evidence/`):

- **Criterion 1, falsified as written.** The trigger isn't "three module creations in a row", and nothing
  sets it off on purpose. About 60 module creations, all answered: 5 in a row on the throwaway (with automation
  mode); the proof's exact names (Main, Core, `<App>_Theme`) back to back; the same on a fresh `mx create-project`
  app opened like the proof (git repo, no automation mode); two creations at once, then find + schema at once (the
  proof's real pattern, read from its transcript: Core and Theme were sent 64 ms apart, and the hang started on the
  next pair); 10 rounds of that; with the hook's `git stash create` before each write; and a replay through a
  headless Claude Code session with suite 1.0.0's hooks (the version the proof ran). Studio Pro's log (one file per
  version, `%LOCALAPPDATA%\Mendix\log\11.12.6\log.0.txt`) has nothing at 14:54:29 local, the moment of the proof's
  hang. Both real sightings (SPB-077 on SPB Starter, 2026-10-28; the proof, 2026-11-03) were a brand-new app's first
  session, with the hang on the call after the theme module.
- **Criterion 2, approved fallback (Gate 1 q2).** New suite tool `open-studio-pro/scripts/revive.mjs`: it pings,
  and if Studio Pro is silent it force-stops that one Studio Pro and reopens the app on the same port. The starter's
  step 2 creates modules one at a time and runs it after each. I chose "check, restart only when silent" over
  "always restart between modules", because the second costs about 3 minutes on every new app for a freeze
  seen twice. Proven: a session's connection survives a restart under it (headless session, list_modules ->
  close + open -> list_modules answered); revive on a suspended (frozen) Studio Pro force-stopped it and had it
  answering again in 121 s with the modules intact. Suite 1.11.0, starter 1.3.0.
- **Criterion 3.** A fresh 11.12.6 app (`C:\Users\Josh\Mendix\spb-114-fresh`, from `mx create-project`, a local
  bare repo as `origin` so the pre-write check proves it current) ran the starter's step 2 (modules) and step 4
  (test switch) plus checks 1-3 in a headless Claude Code session with the repo's suite and starter. To prove the
  recovery path, a test-only watcher froze Studio Pro (suspended its process) right after the theme module landed.
  The session's revive run force-stopped and reopened it, and the session carried on: `Core.CONST_IsTestEnv` was
  created, and checks 1, 2 and 3 passed (whole-app `ped_check_errors` clean). The constant is on disk. 200 s total.
- **Reviews (fresh subagents, no context), two rounds; round 1 fixed in suite 1.11.1 / starter 1.3.1, round 2 and the memory check in suite 1.11.2:**
  - **Round 1.** Fixed:
    - The suite docs had told every project to run revive after any timeout. That is beyond Gate 1, so now
      only the starter's setup runs it on its own; anywhere else, only when Josh asks.
    - It gave up after about 40 s. Now 3 tries.
    - It closed Studio Pro before checking it could reopen it. Now it checks first.
    - A dead lock's reused pid could have been stopped.
    - The 5-minute command timeout was below its worst case.
    - The hands-off reopen ignored `--workspace`.
    - The starter text changed after 1.3.0 had shipped.
  - **Round 2.** Fixed:
    - The `.mpr` command-line rule would have refused a Studio Pro Josh launched from the Start menu, which is
      the real first-session case. Now a holder may have no `.mpr` on its command line.
    - The port check had been skipped entirely. Now anything but this Studio Pro or pid 4 holding the port
      refuses.
    - The app open in another version would have been closed. Now that is refused.
    - The timings didn't fit 10 minutes. Now about 9.5.
    - The 1.11.0 changelog entry had been edited in place. Restored.
  - **Left as is:** a hands-off reopen has a few launcher checks (run configuration, settings) that revive
    doesn't repeat; the kickoff already passed them. Documented in revive.mjs.
- **Final-code end-to-end, two runs:**
  - **Run 1** (1.5 GB free): revive force-stopped the frozen Studio Pro, then the launcher refused the reopen
    for memory (`launch.minFreeRamGB` 1.5). The session parked the three modules, as the step says. Fix: revive
    now checks memory before closing, counting the frozen Studio Pro's own memory as freed. A reopen that
    wouldn't fit is refused with nothing closed.
  - **Run 2** (`spb-114-evidence/fresh-app-model-structure-e2e-final.txt`): the freeze fired at 14:54:25 after
    the theme module. revive made 3 tries, force-stopped pid 14428 and reopened it as pid 20116. The session then
    created `Core.CONST_IsTestEnv`, and checks 1, 2 and 3 passed. 219 s.
  - Revive live with the memory check: 155 s, exit 0.
  - Suite tests 202/202.
- **Filed** from the runs (both existed before this ticket):
  - SPB-161: the after-tool hook calls 11.12.6 writes unsaved.
  - SPB-162: model-structure check 3's argument shape on 11.12.

2026-11-04 Gate 1 approved (`planning/reviews/spb-114-gate-1.html`): Claude may close and reopen Studio Pro
by itself on the throwaway and a fresh test app only; if no workaround inside Studio Pro is found, the starter
restarts Studio Pro by itself between module creations. Variable to rule out: the proof app ran without
`--enable-automation-mode`, the throwaway runs with it.

The hung Studio Pro was left running for Josh to close (PID 30676 on 2026-11-03). Ledger:
`C:\Users\Josh\Mendix\spb-agentic-proof\work\setup.md`, "Step 3".
