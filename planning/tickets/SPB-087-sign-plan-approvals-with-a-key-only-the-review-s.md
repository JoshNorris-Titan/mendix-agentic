---
id: SPB-087
title: Sign plan approvals with a key only the review server holds
type: story
status: cancelled
priority: P2
epic: 
estimate: M
assignee: josh
labels: [security, approvals]
depends_on: []
requested_by: 
---

# SPB-087 — Sign plan approvals with a key only the review server holds

## Context

From the SPB-059/083 reviews (2026-12-10): the approval hook can't stop forgeries that never name the plan or the wording: approvals.mjs record() called through node, a curl to serve.mjs /approve, git apply/checkout/restore/merge/stash or tar restoring a forged plan, swapping current-ticket, running gate.mjs with MENDIX_AUTONOMOUS_RUN unset, PATH shadowing. Listed as known limits in hooks/require-approval.mjs. Fix: serve.mjs holds a secret the session can't read and signs each approval line (HMAC); Gate 3 verifies the signature.

## Acceptance criteria

- [ ] 

## Notes

Cancelled 2026-12-10: Josh decided not to add this extra approval protection.
