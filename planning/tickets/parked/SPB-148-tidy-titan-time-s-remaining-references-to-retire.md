---
id: SPB-148
title: "Tidy Titan Time's remaining references to retired tools"
type: chore
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [titan-time]
depends_on: []
requested_by: 
---

# SPB-148 — Tidy Titan Time's remaining references to retired tools

## Context

Left by SPB-137's move (two fresh reviews of the workspace, 2026-11-04). None breaks a hook; they point readers at things that no longer exist. main\.ai-context\skills (and shared\'s older copy): mxcli-fallback.md /diff-local and /refresh-catalog, studio-pro-mcp.md /snippet, and hits in alter-page, generate-domain-model, test-app, test-microflows, verify-with-oql, write-lint-rules (point at the suite's lint toolkit or inline the mxcli). shared\.ai-context is older than main's (keyboardshortcut, motion, presence, widgets\_index) and isn't synced. main\tools\PAGE-EDIT-SAFETY.md:101 and page_edit_ledger.py:17 name pre-write-checkpoint.sh. main\.gitignore:38-54 comments (slash commands, the four channels, Host workflow). main\.claude\lint-rules\README.md still holds the lists now in docs\lint-register.md: cut it to a pointer. tt-instance.ps1 comments (slash commands and subagents; CLAUDE.md said to be gitignored). Workspace .claude\settings.json 'skills and slash commands'. main\.claude\hooks\guard-exec.sh header 'section 1' git rules. tt-checkout.py 'checkpoint the wrong checkout'. screen-demo scripts\lib\env.mjs 'Golden rule 5'. pre-commit-check SKILL.md:315 backup.ps1 (already wrong). tests\CLAUDE.md:24 names guard-git.py (its own repo; fix by PR). instances.json _reservedPorts lacks 7787 (WebCoQuote) that mendix-project.json has.

## Acceptance criteria

- [ ] A search of the workspace, `main\` and `shared\` for the retired names (guard-git.py, pre-write-checkpoint, model-code-review, model-porter, next-task, /lint, /test, /explore, /snippet, /diff-local, /refresh-catalog, /create-entity, /create-crud, /validate-project) finds none outside history and this ticket
- [ ] `tt-instance.ps1 doctor` still passes

## Notes

2026-11-05: same team-repo branch as SPB-142 (3a539589, 0d54e24b) plus local workspace edits; tests repo PR https://github.com/JoshNorris-Titan/titan-time-e2e/pull/197. tt-instance.ps1 doctor passes. Remaining retired-name hits clear once Josh merges the SPB-142 branch and PR #197 (a dated README history entry stays). next-task is not a retired name (suite skill since 1.18.0).
