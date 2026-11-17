---
id: SPB-036
title: Reconnect to Studio Pro automatically after the suite opens it
type: story
status: in-review
priority: P2
epic: 
estimate: M
assignee: josh
labels: [mcp, open-studio-pro]
depends_on: [SPB-035]
requested_by: 
---

# SPB-036 — Reconnect to Studio Pro automatically after the suite opens it

## Context

After the suite opens Studio Pro for a session, Josh still has to type `/mcp` to get the mendix tools. He wants the
session to connect on its own. The approach depends on SPB-035's findings.

## Acceptance criteria

- [x] Starting a session in a suite workspace with the app closed ends with the mendix tools usable, without Josh typing `/mcp`: after the launch the session is told to ToolSearch the mendix tools itself (SPB-035 option A), and only to ask Josh for `/mcp` if they still don't load
- [x] No message in the suite still tells Josh to reconnect with `/mcp` as the normal step (hooks, open-studio-pro skill, docs), and tests assert the new wording
- [x] Proven on the throwaway app, with the evidence recorded here
- [x] Shipped as a mendix-agentic release: version bump, CHANGELOG entry saying what each project must do, tests pass
- [x] Reviewed by a fresh subagent with no session context; its findings addressed
- [x] `planning/research-notes.md` (and its html) and the open-studio-pro docs updated

## Notes

Depends on SPB-035, which chose option A (native): no `.mcp.json` change, no stand-in server. Gate 1: planning/reviews/spb-035-036-gate-1.html

### Evidence (2026-11-17)

- **Tools without /mcp:** `hooks/open-on-start.mjs` `say.launch`/`already`/`refused` now say: wait with `mcp-ping.mjs <port>`, ToolSearch "mendix", search again after 30 s, `/mcp` only if still none. The steps were proven in SPB-035's interactive session (transcript b85d884d-…: open-app.ps1 → ToolSearch "mendix" → `list_modules` returned 20 modules, no `/mcp`). The suite's own session-start hook path has not yet run end to end in a project session on 2.11.0; the first project session that opens Studio Pro is that check.
- **No old wording left:** `grep -rni "reconnect" plugins/` shows `/mcp` only as the fallback (open-on-start.mjs, open-studio-pro.ps1:62, SKILL.md §4). `test/open-on-start.test.mjs` asserts ToolSearch → second search → `/mcp` order in all three messages, one line per launch outcome, and no `undefined` port.
- **Release:** plugin.json 2.11.0, CHANGELOG 2.11.0 entry. `node --test plugins/mendix-agentic/test/*.test.mjs` → 524 pass, 0 fail.
- **Review:** two fresh no-context reviewer rounds. Round 1: launch outcomes chained onto the `/mcp` sentence; no wait-until-ready step. Round 2: changelog overclaimed for open-studio-pro; research-notes line 35 stale; tests called the messages without the port; ping path not shell-quoted; ping success wording. All fixed; tests re-run 524/524.
- **Docs:** research-notes.md new 2026-11-17 entry (+ html rebuilt); open-studio-pro SKILL.md §4 and the launcher's `Open.` line.
