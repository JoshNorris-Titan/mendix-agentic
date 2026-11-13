---
id: SPB-184
title: Port the unused-widget and role-surface reports into the suite
type: story
status: backlog
priority: P3
epic: SPB-097
estimate: M
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-184 — Port the unused-widget and role-surface reports into the suite

## Context

Decided by SPB-107 (2026-11-05): w5 from SPB-098's sort is ported. Titan Time has two read-only
reports in `main/.claude/tools/`: `widget-census.mjs` (which widget packages in `widgets/` the model
actually places, across pages, layouts, snippets and add-on modules, with a keep list for packages
that stay on purpose) and `surface-snapshot.py` (a sorted, diffable list of every page a role can
open and the conditionally visible widgets on them). Both answer questions every project has: what an
add-on upgrade quietly brought back, and what a role can reach after a security change (WebCoQuote's
security review, SPB-180, is the next one that needs it). `surface-snapshot.py` depends on a private
`mxunit` reader at `C:\Users\Josh\titan-analysis`, so the port needs its own unit reader or a route
through the Studio Pro connection.

## Acceptance criteria

- [ ] The suite has a read-only widget census: every `.mpk` in `widgets/` with the documents that place it, `--unused` lists the ones nothing places, a project keep list (with a reason per package) silences known ones; it never exits non-zero on a finding
- [ ] The suite has a read-only role-surface report: for a named role, every page its page-level grant opens and the conditionally visible widgets on them, sorted and stable so two runs diff cleanly; it needs nothing outside the suite and the checkout
- [ ] Both run on Studio Pro 11.12 and 11.15 checkouts, shown on the throwaway app or a proof copy, and each has a plugin test
- [ ] A skill or the pre-commit check says when to run them (after an add-on upgrade; after a security change)
- [ ] Shipped as a suite release with a `CHANGELOG.md` entry; Titan Time's two copies are listed for retirement once it takes the release

## Notes
