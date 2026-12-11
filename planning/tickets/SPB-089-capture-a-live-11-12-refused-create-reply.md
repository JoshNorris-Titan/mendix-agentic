---
id: SPB-089
title: Capture a live 11.12 refused-create reply
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [11.12, hooks]
depends_on: []
requested_by: 
---

# SPB-089 — Capture a live 11.12 refused-create reply

## Context

From SPB-058 (2026-12-10): the after-tool hook's refused-create handling was built from the WebCoQuote report and recorded update replies; no 'Creating documents failed (n of m)' or 'partially succeeded' create reply has been captured live on 11.12.2/11.12.6. Capture one on the throwaway and check the hook's parsing against it.

## Acceptance criteria

- [x] Live 11.12.6 `ped_create_document` replies are captured on the throwaway: a refused create, a both-failed and a partially-succeeded one
- [x] The after-tool hook's refused-create parsing is checked against each, and clears exactly the refused documents
- [x] The replies are kept as hook test fixtures and tested-limits says so; released

## Notes

- Evidence (criterion 1): `planning/reviews/SPB-089-evidence/ped_create_document.refused.11.12.6.json` "Creating documents failed (1 of 1): ERROR: 'MyFirstModule.ZZ089_Queue': Document type 'Queues$Queue' cannot be created"; `.partial.11.12.6.json` "Creating documents partially succeeded (1 of 2)"; `.both-failed.11.12.6.json`; `check-after-refused-create.txt` "Could not find 'MyFirstModule.ZZ089_Queue'" (nothing was made). Captured with planning/tools/capture-refused-create.mjs.
- Evidence (criterion 2): commit 8ec9687 adds a hooks.test.mjs case feeding each reply to after-tool.mjs (as the whole result and as its content list); the SPB-058 parsing clears exactly the refused documents, so the hook needed no change. `touched-tests.txt` 89/89 pass. Reviewer G: met.
- Evidence (criterion 3): fixtures under plugins/mendix-agentic/test/fixtures/studio-pro-11.12/; tested-limits.md updated; CHANGELOG 2.27.0 Docs. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Side finding (documentContent on every document, plain-string enum captions): SPB-129.
