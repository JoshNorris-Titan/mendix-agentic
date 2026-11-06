---
id: SPB-244
title: Take suite 1.22.0 on every project on the suite
type: chore
status: in-progress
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

- [ ] Release cut: tag `mendix-agentic--v1.22.0` and `release` at the same commit (`git ls-remote`)
- [ ] Titan Time, Brookfield, WebCoQuote, Ameristar Orion X and DataConnect each upgraded 1.21.0 -> 1.22.0, recorded in `.claude/mendix-project.json` (`raw/<project>-upgrade.txt`, exit 0)
- [ ] Each project's workspace doctor on the installed 1.22.0 says "All clear" (`raw/<project>-doctor.txt`, exit 0)
- [ ] The installed copy's guard-vc gives a combine pass for Josh's WebCoQuote words (`raw/installed-guard-vc.txt`)
- [ ] Brookfield and Ameristar's settings change committed and pushed; nothing committed for WebCoQuote, Titan Time or DataConnect

## Notes
