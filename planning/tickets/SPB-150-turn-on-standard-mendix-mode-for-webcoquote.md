---
id: SPB-150
title: Turn on standard Mendix mode for WebCoQuote
type: task
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [webcoquote, setting]
depends_on: [SPB-149, SPB-138]
requested_by: 
---


# SPB-150 — Turn on standard Mendix mode for WebCoQuote

## Context

Josh asked for this on 2026-11-04. WebCoQuote's client expects the standard Mendix tools, and the
app already uses Data grid 2 on its pages (`grid-tables.md` names it as the project that does).
Once SPB-149 gives the suite a standard-mendix-mode, WebCoQuote should turn it on so the suite
stops steering its screen work toward hand-built tables and widgets. It waits on SPB-138 too,
because until WebCoQuote is on the suite the setting has nothing to read it.

## Acceptance criteria

- [ ] WebCoQuote's `.claude/mendix-project.json` turns standard-mendix-mode on, and `workspace-doctor.mjs` reports it as on
- [ ] Any WebCoQuote project rule that already said "use the standard widgets" by hand is removed or pointed at the setting, so the rule lives in one place
- [ ] Shown on `wq-proof` first: a screen ticket's plan with a table chooses Data grid 2, and the reviewer raises no finding for it
- [ ] The real workspace change is committed on WebCoQuote's usual branch flow, not pushed to its main by the suite

## Notes

- Depends on SPB-149 (the mode) and SPB-138 (WebCoQuote on the suite).
