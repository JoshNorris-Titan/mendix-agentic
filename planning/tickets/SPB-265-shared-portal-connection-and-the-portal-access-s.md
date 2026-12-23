---
id: SPB-265
title: Shared Portal connection and the portal-access skill
type: story
status: in-progress
priority: P2
epic: SPB-263
estimate: L
assignee: josh
labels: []
depends_on: [SPB-264]
requested_by: 
---

# SPB-265 — Shared Portal connection and the portal-access skill

## Context

Every other skill in the epic needs one connection that knows the allowed actions, how risky each is, and which app it may touch. `lib/mendix-cloud.mjs` sends only GET today, and `release-runbook` says never to ask Josh for a token with `mx:deployment:write`. Josh's decisions replace that rule.

## Acceptance criteria

- [ ] The one general token is stored encrypted for the Windows user, used by every project, and never printed or committed; the plain-text copies are no longer needed
- [ ] portal-access shows what the token can do on this app and what is missing
- [ ] A request for another app, or for an action not on the list, is refused before anything is sent
- [ ] A risky action can't run without the matching shown change and Josh's yes; a changed or reused one is refused
- [ ] Hands-off runs can only read
- [ ] The old read-only wording is replaced in the release-runbook, check-logs and starter docs; the four existing cloud skills still work with `MENDIX_PAT`
- [ ] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- The Marketplace token's encrypted store in `marketplace-update` is the pattern to reuse.
- New project apps have no ID until they exist, so creating a project needs its own rule in the app lock.
