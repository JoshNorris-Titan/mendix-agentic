---
id: SPB-064
title: "version-control: reopen Studio Pro after a commit, merge or pull made outside it"
type: task
status: done
priority: P2
epic: 
estimate: S
assignee: josh
labels: [version-control, webcoquote]
depends_on: []
requested_by: 
---

# SPB-064 — version-control: reopen Studio Pro after a commit, merge or pull made outside it

## Context

WebCoQuote 2026-12-04 (QUOTE-4): a merge (4c13fc8) was committed while Studio Pro stayed open on the checkout. Studio Pro's in-memory model kept the other side of the app settings and project security, so later saves dropped the merge's after-startup flow, DocumentGeneration.User on four user roles and two private constant values; the quote PDF then failed (404, then 403). Fixed by closing Studio Pro without saving, restoring the settings file and reopening. Josh approved adding the rule to the version-control skill (Gate 6 process lesson).

## Acceptance criteria

- [x] plugins/mendix-agentic/skills/version-control/SKILL.md says: after a commit, merge or pull made outside Studio Pro, close it without saving and reopen before the next model write (added 2026-12-04 from the WebCoQuote session).
- [x] Shipped in a plugin release (version bump, CHANGELOG entry, release branch moved).

## Notes

The skill text is edited in the working tree but not committed or released: the WebCoQuote session that made it was under Josh's no-push rule. A session in this repo releases it.

**Close-out evidence (2026-12-09).** The text was already in 2.23.0 (commit 317a57e is an ancestor of tag `mendix-agentic--v2.23.0`, checked with `git merge-base --is-ancestor`), but the CHANGELOG had no line for it. 2.24.0's entry adds it under "Shipped in 2.23.0 without a note". Released in 2.24.0 (tag `mendix-agentic--v2.24.0`, commit `95b9b92`; `release` moved to `95b9b92`, checked with `git ls-remote`).
