---
id: SPB-248
title: Take suite 1.23.0 on WebCoQuote
type: task
status: done
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, webcoquote]
depends_on: []
requested_by: 
---

# SPB-248 — Take suite 1.23.0 on WebCoQuote

## Context

Josh, 2026-11-06, approving SPB-245: 'approved, release it and roll out to WebCoQuote'. 1.23.0 takes out version-control's Yes/No box (his message is the go-ahead). WebCoQuote first so he can retry 'commit, pull and push' there (SPB-242). As SPB-244: suite upgrade and workspace doctor; WebCoQuote's tooling is never committed. The other projects aren't asked for yet.

## Acceptance criteria

- [x] Release cut: tag `mendix-agentic--v1.23.0` and `release` at the same commit (`git ls-remote`)
- [x] WebCoQuote upgraded 1.22.0 -> 1.23.0, recorded in `.claude/mendix-project.json` (`raw/webcoquote-upgrade.txt`, exit 0)
- [x] WebCoQuote's workspace doctor on the installed 1.23.0 says "All clear" (`raw/webcoquote-doctor.txt`, exit 0)
- [x] The installed copy's guard-vc allows Josh's "commit, pull and push" in WebCoQuote with no box (`raw/installed-guard-vc.txt`)
- [x] Nothing committed for WebCoQuote (its tooling is never committed)

## Notes

Done 2026-11-06. Evidence: `planning/reviews/rollout-1.23.0/summary.txt` and `raw/`. Release tag, `release` and `main` at
310f290 (`git ls-remote`). upgrade --check and upgrade exit 0 (1.22.0 -> 1.23.0); doctor All clear; installed guard-vc
allows the commit with combine "rebase", pass tied to WebCoQuote; installed vc.mjs has no Popup. The other four
projects stay on 1.22.0 until Josh asks.
