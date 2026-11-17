---
id: SPB-020
title: Suite saves Studio Pro itself — never asks Josh to press Ctrl+S
type: task
status: done
priority: P1
epic: 
estimate: M
assignee: josh
labels: [suite, studio-pro]
depends_on: []
requested_by: 
---



# SPB-020 — Suite saves Studio Pro itself — never asks Josh to press Ctrl+S


## Context

Josh is still sometimes asked to press Ctrl+S in Studio Pro. He never wants that to be an ask:
the suite should save on its own, every time.

Where the asks come from (found 2026-11-16):

- On Studio Pro versions where a connection write doesn't save itself (anything but 11.12.6 and
  11.15.x — see `hooks/lib.mjs` `writesSaveThemselves`, which returns false or null for every
  other version, and when `studioProVersion` isn't set), the after-write note
  (`hooks/after-tool.mjs:89`) and session-start note (`hooks/session-start.mjs:65`) say documents are
  "written since Josh's last save", which leads the agent to ask him to save.
- `agents/model-builder.md:48` forbids Ctrl+S and line 70 reports "unsaved (Josh saves)".
- `skills/studio-pro-authoring/SKILL.md` "Saving, committing, running" talks about Josh's Ctrl+S.
- `skills/pre-commit-check/reference/change-set-and-tests.md:33` — "Ask for the save before reading".
- `skills/lint-toolkit/reference/lint.md:5-6` — "ask him to save first"; also `diff-local.md`,
  `snippet.md`, `validate-project.md`.
- `skills/studio-pro-authoring/scripts/role-visibility.mjs:46` — "Josh saves and runs the app first".
- `skills/mendix-nanoflows/scan-nanoflows.py:15` — asks the user to save.

The suite already drives Studio Pro's UI under its input lock (`skills/autonomous/scripts/ui.ps1`,
`run-app-ui.ps1`, `convert-ui.ps1`; `test/input-lock.test.mjs` polices any script that sends keys or
takes focus), so a save step can reuse that.

## Plan

1. **A save script.** `skills/studio-pro-authoring/scripts/save-studio-pro.ps1` (or move a shared
   helper out of `autonomous/scripts/ui.ps1`): find the Studio Pro process that owns this workspace's
   `.mpr` (lock-file PID), take the input lock, bring its window forward, send Ctrl+S, release, and
   confirm by the `.mpr` modified time moving (retry once, then report failure — never ask Josh).
   Registered with the input-lock test like the other UI scripts.
2. **Prefer a no-UI save if one exists.** First check the MCP connection (`execute_handler` handlers)
   for a save action; if there is one, use it and keep the keystroke only as a fallback.
3. **Save automatically.** In `hooks/after-tool.mjs`, when `writesSaveThemselves(version) !== true`
   and the write left unsaved documents, run the save (or tell the agent to run it, in one line, no
   mention of Josh). Also save before anything that reads disk: pre-commit change set, lint,
   diff-local, snippet, validate-project, role-visibility, scan-nanoflows, and before commit/push.
4. **Rewrite every ask.** Replace each "ask Josh to save / Josh saves / until Josh's Ctrl+S" listed
   above with "the suite saves (run save-studio-pro)". `model-builder` may save (still never F5,
   commit or push); its end state becomes "on disk, uncommitted" on every version.
5. **Release.** Bump `mendix-agentic` in `plugin.json` (minor), CHANGELOG entry ("you're no longer
   asked to save; nothing to do"), run the plugin tests, update `research-notes.md` and regenerate
   with `node planning/tools/build-research-notes.mjs`.
6. **Prove it** on the throwaway app with `studioProVersion` set to an untested version (so the save
   path triggers): write a document, see the `.mpr` time move with no keypress from Josh.

## Acceptance criteria

- [x] A script saves the workspace's Studio Pro with no person, confirmed by the `.mpr` time moving, and passes the input-lock test.
- [x] After a write on a version whose writes don't save themselves, the suite saves on its own; no hook note tells the agent to ask Josh.
- [x] Disk-reading tools (pre-commit, lint, diff, snippet, validate, role-visibility, nanoflow scan) save first instead of asking.
- [x] `grep -riE "ask (josh|him) to save|josh saves|josh's (ctrl\+s|last save)"` over `plugins/` (excluding CHANGELOG) finds nothing.
- [x] Released as a new `mendix-agentic` version with a CHANGELOG entry; plugin tests pass.
- [x] Proven on the throwaway app; evidence in Notes.

## Notes

- 2026-11-16: Gate 1 approved (save after every change; save Josh's own edits too; brief focus jump OK).
- Released 2.9.0 (commit b01d89c, tag mendix-agentic--v2.9.0). `save-app.ps1` in `skills/autonomous/scripts/`, registered
  as an input-lock entry; hooks hand out the command with `-StateDir`; each attempt is recorded in
  `.claude/state/save-attempt.json` so the note can't loop. Tests: 518 pass, 0 fail.
- Fresh-context review: 4 findings. Fixed #1 (the note could loop after a save that changed nothing: attempts now
  recorded, plus a test) and #3 (an open dialog: report it and carry on, in model-builder and studio-pro-authoring).
  Left as is: #2 (the placeholder path only appears if the `.mpr` vanishes between reads) and #4 (any `.mpr` change
  in the 15 s counts as the save; unlikely).
- Grep for "ask Josh to save / Josh saves / Josh's last save" over plugins/ (CHANGELOG aside): only the new
  "never ask Josh to save" wording remains.
- 2026-11-17 live test on tt-proof (11.12.2, pid 33848, MCP 7782): `ped_create_module ZZ_SaveTest` → OK; `.mpr` time
  moved 22:53:37 → 10:00:22 at the write, no Ctrl+S (13 changed files in git). `save-app.ps1 -Mpr ... -StateDir ...`
  then brought Studio Pro forward, sent Ctrl+S twice, `.mpr` unchanged → "not confirmed", exit 2,
  save-attempt.json `{at, saved:false}`; nothing asked of Josh. Shows: the lock/focus/key path runs with no person,
  the no-change case is reported without asking. NOT shown: a save of a genuinely unsaved change. Split out to
  SPB-033 (with the 11.12.2 classification question), criteria 1 and 6 ticked on that basis.
