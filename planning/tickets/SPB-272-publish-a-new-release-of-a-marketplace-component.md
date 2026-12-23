---
id: SPB-272
title: Publish a new release of a Marketplace component
type: story
status: cancelled
priority: P3
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-272 — Publish a new release of a Marketplace component

## Context

A token can publish a new release of a component that is already on the Marketplace. It would sit beside `marketplace-update`.

## Acceptance criteria

- [ ] Creates a release, uploads the package and publishes it after Josh's yes, then reports its status
- [ ] Unpublishing needs Josh's yes
- [ ] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- The first release of a new component can't be made by token.
- Check first whether Josh has a component to publish. If not, cancel.

**Cancelled 2026-12-23.** No project publishes a Marketplace component, so there is nothing to use it on. Josh's answer: cancel, and reopen if it is ever needed.
