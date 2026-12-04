---
id: SPB-063
title: Studio Pro window scripts click directly instead of pressing keys
type: task
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [suite, studio-pro]
depends_on: []
requested_by: 
---

# SPB-063 — Studio Pro window scripts click directly instead of pressing keys

## Context

The suite's Studio Pro window scripts (`plugins/mendix-agentic/skills/autonomous/scripts/`) mix two
kinds of action. Some operate controls directly through UI Automation patterns (Invoke,
ExpandCollapse, SelectionItem, Value), which work with Studio Pro behind other windows. Others
bring Studio Pro to the front (`Assert-Front`: an Alt tap, `SetForegroundWindow`, Esc) and then press
keys or move the real mouse, which takes over Josh's screen and needs the machine-wide input lock.

The 2026-12-04 research (`planning/reviews/studio-pro-automation-research.html`, five agents) found
no better tool to replace PowerShell: every library talks to the same accessibility layer, so what
works without the foreground depends on Studio Pro. The gain is to use direct patterns wherever
Studio Pro exposes them. Josh chose this route "for now" (2026-12-04), ahead of moving save, commit
and run onto the 11.15+ MCP server.

Where keys or the real mouse are used today:

- `save-app.ps1` — `Assert-Front` + Ctrl+S. Mendix's docs say Ctrl+S saves the active document only;
  File › Save All saves every open document. Only runs on versions whose writes don't save
  themselves (`hooks/lib.mjs` `writesSaveThemselves`: everything except 11.12.6 and 11.15.x).
- `run-app.ps1` — `Front` before every look at the Run menu (it listed no items in the background
  in an earlier test).
- `convert-ui.ps1` — left click to select the App Explorer row, right click for the context menu,
  Esc to close it; on 11.12.2, click + Right arrow to open a module row with no expand pattern.
- `private-value.ps1` — real click on the app node's expand button and a double-click on its
  Settings row.
- `ui.ps1` and `run-app-ui.ps1` each carry their own copy of `Assert-Front` and the click helpers.

Already direct: `sp-commit.ps1` and `sp-merge.ps1` (Version Control menu, dialogs), and everything
inside dialogs.

## Acceptance criteria

- [ ] A probe script reports, per Studio Pro version tested, which of these work with Studio Pro behind another window: File › Save All, Run › Run Locally / Stop, App Explorer row select, the app node's Settings row, and UIA3 `ShowContextMenu` on an App Explorer row. Run on 11.12.6 (throwaway) and 11.15 (a proof copy); output saved in Notes.
- [ ] `save-app.ps1` invokes File › Save All directly, without `Assert-Front` or Ctrl+S, where the probe showed it works; the old route stays only as a fallback, and the output says which route ran.
- [ ] `run-app.ps1`, `convert-ui.ps1` and `private-value.ps1` drop each foreground, key press and real click the probe showed a direct pattern can replace; each one that stays has a comment naming the probe result that keeps it.
- [ ] One `Assert-Front` and one set of click helpers, in `ui.ps1`; `run-app-ui.ps1` uses them.
- [ ] Live runs on the throwaway app with Studio Pro behind another window: save, run start/stop, convert a microflow to a nanoflow and back, set a private value. Each passes; each run's output in Notes.
- [ ] Plugin release: version bump, CHANGELOG entry, plugin tests pass, `release` branch moved.

## Notes

- Research page: `planning/reviews/studio-pro-automation-research.html`.
- 2026-12-04: a stray `can ` on line 1 of `save-app.ps1` (auto-committed 98a96dc) was removed in this session; it never reached `release`.
- Out of scope: moving save/commit/run onto the MCP server, the screen-takeover VM, the "never commit" vs `version-control` rule clash.
