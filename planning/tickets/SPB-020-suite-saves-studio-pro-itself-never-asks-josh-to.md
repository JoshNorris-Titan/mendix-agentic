---
id: SPB-020
title: Suite saves Studio Pro itself — never asks Josh to press Ctrl+S
type: task
status: in-progress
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

- [ ] A script saves the workspace's Studio Pro with no person, confirmed by the `.mpr` time moving, and passes the input-lock test.
- [ ] After a write on a version whose writes don't save themselves, the suite saves on its own; no hook note tells the agent to ask Josh.
- [ ] Disk-reading tools (pre-commit, lint, diff, snippet, validate, role-visibility, nanoflow scan) save first instead of asking.
- [ ] `grep -riE "ask (josh|him) to save|josh saves|josh's (ctrl\+s|last save)"` over `plugins/` (excluding CHANGELOG) finds nothing.
- [ ] Released as a new `mendix-agentic` version with a CHANGELOG entry; plugin tests pass.
- [ ] Proven on the throwaway app; evidence in Notes.

## Notes
