---
id: SPB-091
title: Brookfield dry run on the laptop after the token-path fix
type: task
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: [SPB-090]
requested_by: 
---

# SPB-091 — Brookfield dry run on the laptop after the token-path fix

## Context

From SPB-044 (2026-12-10): Brookfield is the first real project where open-app.ps1 and the suite both start the model service on one port. Open it through open-app.ps1 on the laptop and confirm model.mjs finds the token and a hands-off dry run gets past the model checks.

## Acceptance criteria

- [x] Brookfield opens through the suite clone's `planning\tools\open-app.ps1 -App brookfield`, with its model port,
      Studio Pro arguments and token name taken from the workspace's `.claude/mendix-project.json`, and MCP answering
- [x] The clone's `model.mjs` (run against the Brookfield workspace) finds the token at
      `%LOCALAPPDATA%\mendix-agentic\<autonomous.app>.model-token` and reads through the model service
- [x] A hands-off dry run (kickoff's checks up to, not including, `start.mjs`; the MCP ping; the workspace doctor)
      gets past the model checks; no ticket started, no session, no model writes, no commits, no Jira
- [x] Brookfield's checkout is left as it was (branch, HEAD, staged content, `App.mpr`), Studio Pro closed, and the
      11.12.6 MCP port setting put back

## Notes

- **2026-12-11, done on the laptop over SSH (autonomous session; Gate 1 and final approval skipped by Josh's
  pre-approval).** Criteria written by the session (the ticket had none), from the Context. Brookfield's installed
  suite (2.8.1) was not touched: the clone's scripts (`mendix-agentic-sb`, 2.29.0 + branch `sb-laptop-tickets`) ran
  against the workspace with `MENDIX_WORKSPACE`. Evidence `planning/reviews/SPB-091-evidence/`.
  - Open (`open-app-brookfield.txt`): `settings: model port 8795 from ...Brookfield\.claude\mendix-project.json; args
    '--enable-automation-mode' from ...; token name brookfield-timesheet-isv from ...`; port 7782 -> 7795; `model
    service: 127.0.0.1:8795, token in ...\mendix-agentic\brookfield-timesheet-isv.model-token`; `lock: brookfield is
    held by studiopro pid 33024`; `mcp: {"port":7795,...,"appOpen":true}`; exit 0 (side by side path: port proven the
    new Studio Pro's own).
  - Dry run (`dry-run.txt`, script `dry091.ps1`): `config.mjs` exit 0, `proven=True`, app brookfield-timesheet-isv,
    11.12.6, mcpPort 7795, modelPort 8795, commitVia git; `.mcp.json` mendix -> `http://localhost:7795/mcp`; mendix
    pre-approved in settings.json and settings.local.json; mcp-ping exit 0; token present (port 8795); `model.mjs list
    Projects$Module` exit 0 (modules listed); 61 microflows read through the model service; `workspace-doctor.mjs`
    `All clear.` (app: `main is open in Studio Pro, pid 33024`, `port 7795 is served by that same Studio Pro`).
  - `start.mjs` was not run: it would start a ticket and write run state, and it would refuse anyway, since
    Brookfield's checkout has 177 uncommitted (staged) changes from its template import. A real hands-off run on
    Brookfield needs that first commit first (follow-up for Josh/orchestrator, not this ticket).
  - After (`close-and-after.txt`): closed with the clone's `close-app.ps1` (exit 0, lock gone). Git status identical (177
    lines), branch main at b1f78fd, staged blobs identical (`git ls-files -s` against a copy of the index taken
    before; the index file's own hash differs, as git refreshes its cached file data, but its entries are identical), `App.mpr` hash unchanged. Studio Pro
    rewrote `vendorlib` (content confirmed unchanged), `theme-cache` and `project-settings.user.json` (newer times,
    same sizes; content not compared), and the stale `App.mpr.lock` from an earlier session is
    gone. 11.12.6 MCP port put back to 7782.
- **Review follow-up (2026-12-11).** The dry run copies kickoff's checks by hand (`dry091.ps1`) rather than running
  `kickoff.ps1`, so these kickoff refusals were not exercised: `disabledMcpjsonServers` naming mendix (only the
  pre-approval lists were printed), the `.mcp.json` URL's port matching `mcpPort` (printed, `:7795`, not tested by
  kickoff's own match), `-Branch` for a `commitVia: studio-pro` workspace (Brookfield commits via git), and Windows
  Terminal's presence. `config.mjs`'s `proven` refusal was exercised (it passed, `proven=True`).
- **Brookfield commit through Studio Pro, local only (Josh's choice, 2026-12-11): not made.** Version Control › Commit
  showed "The project contains errors. Do you still want to commit?"; answered No and stopped. `mx check`: 2 errors,
  `CE1613` "The selected page 'MyFirstModule.Home_Web' no longer exists." (navigation profile 'Responsive' and a menu
  item). Preparing the commit, Studio Pro added its standard lines to `.gitignore` and took
  `theme-cache/web/theme.compiled.css(.map)` out of the index; left as it made them. Nothing committed or pushed (HEAD
  and origin/main b1f78fd), Studio Pro closed, port back to 7782. Evidence `SPB-091-evidence/brookfield-commit.txt`.
  To finish: set a home page that exists, then commit with `bf-commit.ps1` (dump first for the commit-only button).
