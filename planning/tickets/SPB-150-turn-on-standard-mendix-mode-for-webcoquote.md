---
id: SPB-150
title: Turn on standard Mendix mode for WebCoQuote
type: task
status: done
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

- [x] WebCoQuote's `.claude/mendix-project.json` turns standard-mendix-mode on, and `workspace-doctor.mjs` reports it as on
- [x] Any WebCoQuote project rule that already said "use the standard widgets" by hand is removed or pointed at the setting, so the rule lives in one place
- [x] Shown on `wq-proof` first: a screen ticket's plan with a table chooses Data grid 2, and the reviewer raises no finding for it
- [x] ~~The real workspace change is committed on WebCoQuote's usual branch flow, not pushed to its main by the suite~~ Superseded (2026-11-05): Josh's rule is that WebCoQuote's agentic tooling is never committed (Sales-main or ui); the change is in the workspace only, which has no repo

## Notes

- Depends on SPB-149 (the mode) and SPB-138 (WebCoQuote on the suite).
- 2026-11-05, with the WebCoQuote rollout of 1.18.0 (Josh pre-approved: no Gate 1 stop, recommended options taken). Evidence: `planning/reviews/spb-150-evidence/summary.txt`.
  (1) `"standardMendixMode": true` in the workspace's `mendix-project.json`; installed 1.18.0 doctor, exit 0 "All clear", "widgets: standard Mendix mode (standardMendixMode: true): Data grid 2 for tables ..." (`reviews/rollout-1.18.0/webcoquote-doctor.txt`).
  (2) `CLAUDE.md` *Design direction* "Mendix / Atlas widgets first" now says the setting is where the rule lives, keeping only WebCoQuote's extras (list views, containers, Atlas building blocks, design properties); the line overriding Titan's hand-built tables dropped. The *Layout* override of `ui\CLAUDE.md`'s "no Data grid 2" stays until the release carrying SPB-145 (already on its project-lines-to-drop list).
  (3) wq-proof with the mode on and WebCoQuote's new `CLAUDE.md` (temporary), installed 1.18.0 via `--plugin-dir`, Studio Pro opened with the suite's open-studio-pro: the plan chose Data grid 2 ("Why: standardMendixMode: true"), built `SalesQuotation.Vendor_Report_SPB150` with `com.mendix.widget.web.datagrid.Datagrid`, error check clean; fresh model-reviewer: no blockers, one should-fix (folder placement), nothing on Data grid 2 (`build-on.txt`, `plan-on.md`). wq-proof restored: Studio Pro force-stopped unsaved, new unit removed, the two pre-existing modified files back to their pre-proof hashes, `git diff` against the pre-proof `git stash create` snapshot empty; its settings and `CLAUDE.md` restored.
  Left for `finish`: nothing on the WebCoQuote side.

Closed 2026-11-05: fresh-context review of the WebCoQuote rollout - settings valid (problems []), doctor All clear, standard mode reported. The commit criterion is superseded: WebCoQuote's tooling is never committed (Josh, 2026-11-05).
