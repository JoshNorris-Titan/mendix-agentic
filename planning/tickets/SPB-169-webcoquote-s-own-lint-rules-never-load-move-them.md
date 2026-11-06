---
id: SPB-169
title: "WebCoQuote's own lint rules never load: move them beside the app"
type: bug
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [webcoquote]
depends_on: []
requested_by: 
---

# SPB-169 — WebCoQuote's own lint rules never load: move them beside the app

## Context

Found by SPB-129 (2026-11-04). mxcli loads a project's Starlark lint rules only from .claude/lint-rules beside the .mpr. WebCoQuote keeps its 29 rules only in its workspace (C:\Users\Josh\Mendix\WebCoQuote\.claude\lint-rules), so every lint it has run saw Mendix's built-in rules alone: 63 findings on wq-proof, 453 with the rules beside the app. Suite 1.14.0's lint-register.mjs now reports MISPLACED there, so with lint.enabled the pre-commit check (step L) and a hands-off Gate 6 stop as untrusted until the rules move. Sales-main already keeps /.claude/ out of its history (.git/info/exclude), so the copy never reaches Sales-main.

## Acceptance criteria

- [ ] WebCoQuote's rules are in `Sales-main\.claude\lint-rules`, outside Sales-main's history (confirmed with `git check-ignore`), and the workspace copy is removed or left as a pointer
- [ ] `lint-register.mjs` on WebCoQuote reports no `MISPLACED`, and a saved lint run shows the project's own rules firing (CUSTOM / CONV / QUAL ids, not only the built-in ones)
- [ ] Its register's turned-off rules match the `.star.off` files beside the app, and Josh has seen the new count of unaccepted findings (453 on wq-proof) with a plan for them: accept by rule, fix, or a follow-up ticket

## Notes
