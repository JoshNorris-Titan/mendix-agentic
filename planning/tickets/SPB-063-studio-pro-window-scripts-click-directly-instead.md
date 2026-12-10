---
id: SPB-063
title: Studio Pro window scripts click directly instead of pressing keys
type: task
status: done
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

Narrowed 2026-12-09 (Josh: "go with your recommendation"): the 11.17 probe showed direct UI Automation actions still bring Studio Pro to the front, and the projects now run on studio-box where nobody uses the screen, so the goal of working behind Josh's windows is dropped. What stays: Save All instead of Ctrl+S, direct presses where they replace a real click safely, and the probe for future versions.

- [x] A probe script reports which Studio Pro steps work with Studio Pro behind another window (menus, explorer row select and scroll, the app node's expand button and Settings row, the context menu without the mouse), run on 11.17 with its output in `planning/reviews/spb-063-evidence/probe-11.17.0.json`.
- [x] `save-app.ps1` presses File › Save All through UI Automation; Ctrl+S stays only as the fallback when the menu route fails or Save All is greyed out (the File menu is closed first); exit codes unchanged; the output names the route.
- [x] `private-value.ps1` presses the app node's expand button through UI Automation where the row has no expand pattern, and clicks it with the real mouse only if that fails. `convert-ui.ps1` keeps its click + Right and its right-click, each with a comment saying why.
- [x] Live run of the new `save-app.ps1` on the 11.17 proof: Save All found greyed out through the menu, File menu closed again, Ctrl+S fallback, "not confirmed" exit 2, `.mpr` time unchanged.
- [x] Fresh-context review of the diff; real findings fixed.
- [x] Plugin release 2.23.1: version bump, CHANGELOG entry, plugin tests pass, `release` branch moved (fc4a45f; `git ls-remote` shows main, release and tag mendix-agentic--v2.23.1 all at fc4a45f).

## Notes

- 2026-12-04 Gate 1 approved (`planning/reviews/spb-063-gate-1.html`), all recommendations: (1) a step that doesn't work in the background falls back to today's route and the output says so; (2) test on 11.12.6 (throwaway), an 11.15 copy and an 11.12.2 copy; (3) every script keeps taking the machine-wide input lock; (4) the probe tries opening the App Explorer context menu without the mouse (UIA3 `ShowContextMenu`, and a posted WM_CONTEXTMENU) and convert uses it only if it works.

- Research page: `planning/reviews/studio-pro-automation-research.html`.
- 2026-12-04: a stray `can ` on line 1 of `save-app.ps1` (auto-committed 98a96dc) was removed in this session; it never reached `release`.
- **Parked 2026-12-04 at Josh's ask ("just prep this for now").** Prepared, not run:
  - `plugins/mendix-agentic/skills/autonomous/scripts/probe-background.ps1` written; it parses clean, and has not been run against Studio Pro yet.
  - **Next:** open the throwaway (`powershell -File planning\tools\open-app.ps1 -App throwaway`), click any other window so Studio Pro sits behind it, then
    `powershell -NoProfile -File plugins\mendix-agentic\skills\autonomous\scripts\probe-background.ps1 -Mpr <throwaway .mpr> -Invoke -Json planning\reviews\spb-063-evidence\probe-11.12.6.json`.
    Repeat with `-App ameristar-proof` (11.15.0) and `-App tt-proof` (11.12.2). tt-proof can only open when no other 11.12.2 Studio Pro is open (WebCoQuote was open on 11.12.2 on 2026-12-04).
  - The probe refuses if Studio Pro is in front or minimized, and stops at the first step that brings it forward. `-Invoke` opens and cancels App Settings and presses File › Save All, so use it only on throwaway or proof apps.
  - The UIA3 context-menu step needs the Windows SDK's `Interop.UIAutomationClient.dll` (present on this machine). If that step works, shipping it needs a way that doesn't depend on the SDK; decide that after the probe.
  - Then change the scripts according to the probe results (criteria 2–4).
- **Before starting (Josh, 2026-12-09):** wait for his go-ahead. Then first review every suite change made since this ticket was parked (git log on `plugins/mendix-agentic/` after 2026-12-04, plus the CHANGELOG) and update this plan and the probe to match, and only then begin.
- **Plan updated 2026-12-09 after reviewing suite 2.22.0 and 2.23.0** (Josh's go-ahead the same day):
  - Which window script still runs where, now: `save-app.ps1` only on 11.12.2 and unset versions (11.12.6, 11.15 and 11.17 save every write themselves); `run-app.ps1` on 11.12.x (11.15+ run through `app-run.mjs`); `convert-ui.ps1` and `private-value.ps1` on every version, 11.17 included; `sp-commit.ps1` / `sp-merge.ps1` commit and push on 11.12 and 11.15 only (11.17 uses the connection), and they already work without the front.
  - So 11.17 joins the probe, and the order is by what each version still uses: 11.17 (convert, private value), 11.12.6 (run, convert, private value), 11.12.2 (save too), 11.15 last.
  - The probe now reads 11.17's explorer row names ("Expand X X") and scrolls the explorer to the top first, as `private-value.ps1` does since 2.23.0.
  - `test/input-lock.test.mjs` already lists `probe-background.ps1` (the REGISTRY gap below is closed).
  - Where it runs: Josh's session is on studio-box (2026-12-09). Studio Pro there: 11.12.6 (Titan Time, open), 11.15.0 (Ameristar, open), 11.17.0 (nothing open; the `spb-072-proof` Ameristar copy). The throwaway, tt-proof and 11.12.2 are on the laptop, which this box can't reach over SSH. The probe never runs on a real project.
- **11.17 probe, 2026-12-09, studio-box** (`planning/reviews/spb-063-evidence/probe-11.17.0.json`; ameristar-1117 proof opened with `open-app.ps1 -App ameristar-1117`, Notepad in front, `-Invoke -Behind <notepad pid>`). Result: **every action that changes something brings Studio Pro to the front; only reading and scrolling stay behind.**
  - In the background (PASS): reading row patterns, scrolling the App Explorer, reading the app node's button.
  - Came to the front (FAIL): expanding File, Run and Version Control (items listed: Save All off, Run Locally on, Commit on); SelectionItem.Select on an explorer row (and the row didn't report selected); Invoke on the app node's expand button (it did expand: Settings row appeared); select + posted Enter on Settings (App Settings didn't open); UIA3 `ShowContextMenu` on a row (also opened no menu).
  - Posted WM_CONTEXTMENU stayed behind but opened no menu.
  - Not Windows' idle loophole: `SPI_GETFOREGROUNDLOCKTIMEOUT` is 2147483647 ms on this box and the last input was 29 s before the run, so the foreground lock was on; Studio Pro came forward anyway.
  - 11.17 explorer rows offer GridItem, SelectionItem, TableItem, ScrollItem only (no ExpandCollapse, no Invoke); the app node's expand button offers Invoke.
  - Probe fixes made on the way: the UIA3 helper loads `Interop.UIAutomationClient.dll` before use; context-menu counting leaves out the main window's menu bar; an app-node-expand step; `-Behind <pid>` to carry on after a step that took the front; a separate explorer-scroll step.
  - Not yet probed: 11.12.6, 11.12.2, 11.15 (on this box only real projects run those versions; the copies are on the laptop).
- **Review and evidence, 2026-12-09.** Fresh-context reviewer on `git diff mendix-agentic--v2.23.0 -- plugins/mendix-agentic`: six findings, all fixed. (1) a greyed-out Save All was taken as "nothing unsaved" (exit 0), unproven on 11.12.2, and `convert-flow.mjs` treats exit 0 as its restore point, so it now falls back to Ctrl+S (exit codes as before); (2) a slow first save could later read as greyed out, gone with (1); (3) a File menu left open could take the Ctrl+S fallback, so it is collapsed first; (4) the app node's expand button toggles, so the probe and `private-value.ps1` press it only on a node 11.17 names as closed; (5) docs: `hooks/lib.mjs` comment, CHANGELOG; (6) a dead check in `private-value.ps1`.
  - Plugin tests after the fixes: `node --test plugins/mendix-agentic/test/*.test.mjs` → tests 620, pass 612, fail 0, skipped 8.
  - Live, 11.17 proof (`open-app.ps1 -App ameristar-1117`, closed after each run): first build printed "nothing unsaved: File > Save All is greyed out ..." exit 0; after the fixes "not confirmed: ... by Ctrl+S (fallback: File > Save All* is disabled) ..." exit 2, File menu state afterwards Collapsed, `.mpr` time unchanged at 19:59:48.
  - The real save through Save All on 11.12.2 is SPB-077 (laptop only).
  - `private-value.ps1` evidence: the probe step "App node expanded by its button" on 11.17 (Invoke on the app node's expand button; Settings row then on screen) is the same call the script now makes. The script itself was not run end to end here: it needs a workspace with an `autonomous` block and an open Gate 3.
- Out of scope: moving save/commit/run onto the MCP server, the screen-takeover VM, the "never commit" vs `version-control` rule clash.
- 2026-12-09 (found closing SPB-073): `probe-background.ps1` is on `main` but not in `test/input-lock.test.mjs`'s REGISTRY, so that test fails on `main` ("these drive Studio Pro and aren't listed in REGISTRY ... probe-background.ps1"). Any release cut from `main` needs it listed first (or the script held back). 2.22.0 was cut from 2.21.0 to avoid it.

**From SPB-072 (2026-12-09):** on 11.17 commit and push go through the connection, so `sp-commit.ps1` and the sp-merge commit/push steps don't run there; the window scripts that still matter on 11.17 are `private-value.ps1`, `convert-ui.ps1` (no route) and the open/close scripts. `private-value.ps1` gained 11.17 handling in 2.23.0 (explorer rows named "Expand X X", a virtualized explorer it scrolls to the top, App Settings grids and boxes without ids); the probe here should include 11.17.
- **Close-out 2026-12-09:** discovered: SPB-077 (prove Save All on 11.12.2) and SPB-078 (the authoring skill's stale "Josh commits from Studio Pro" line, the rule clash listed as out of scope above). Invalidated: none. Deferrable: none. No decision records exist.
