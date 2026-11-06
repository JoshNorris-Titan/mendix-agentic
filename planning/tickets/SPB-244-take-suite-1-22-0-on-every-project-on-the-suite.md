---
id: SPB-244
title: Take suite 1.22.0 on every project on the suite
type: chore
status: done
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, rollout]
depends_on: []
requested_by: 
---

# SPB-244 — Take suite 1.22.0 on every project on the suite

## Context

Josh, 2026-11-06, approving SPB-243 ("approved, go with recs"): put the new version on every project. 1.22.0 lets version-control do the whole commit, pull and push round when the server has moved on (rebase by default, merge when he says so; a clash is backed out). No mirror engine change. Each project: suite upgrade, workspace doctor, as in SPB-241. WebCoQuote needs it for the request that started SPB-243.

## Acceptance criteria

- [x] Release cut: tag `mendix-agentic--v1.22.0` and `release` at the same commit (`git ls-remote`)
- [x] Titan Time, Brookfield, WebCoQuote, Ameristar Orion X and DataConnect each upgraded 1.21.0 -> 1.22.0, recorded in `.claude/mendix-project.json` (`raw/<project>-upgrade.txt`, exit 0)
- [x] Each project's workspace doctor on the installed 1.22.0 says "All clear" (`raw/<project>-doctor.txt`, exit 0)
- [x] The installed copy's guard-vc gives a combine pass for Josh's WebCoQuote words (`raw/installed-guard-vc.txt`)
- [x] Brookfield and Ameristar's settings change committed and pushed; nothing committed for WebCoQuote, Titan Time or DataConnect

## Notes

Done 2026-11-06. Evidence: `planning/reviews/rollout-1.22.0/summary.txt` and `raw/` (upgrade, upgrade --check and doctor per project, exit 0 / All clear; Brookfield ccca17b and Ameristar 4f64310 pushed; installed guard-vc pass with combine "rebase" for Josh's WebCoQuote words). Release tag and `release` at dce033e (`git ls-remote`).
