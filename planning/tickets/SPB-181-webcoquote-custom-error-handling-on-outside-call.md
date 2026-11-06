---
id: SPB-181
title: "WebCoQuote: custom error handling on outside calls and Java actions (CONV013)"
type: task
status: done
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [webcoquote]
depends_on: []
requested_by: 
---

# SPB-181 — WebCoQuote: custom error handling on outside calls and Java actions (CONV013)

## Context

Found by SPB-169 (2026-11-05): CONV013 flags 26 REST and Java action calls with default error handling (OutlookIntegration 15, SalesQuotation 11), so a failed outside call shows the user a generic crash. Josh chose to leave them unaccepted in docs/lint-register.md and fix them here, so WebCoQuote's lint stays at 26 open findings (exit 3) until this is done. List: planning/reviews/spb-169-evidence/wq-register.txt (FINDING CONV013 lines).

## Acceptance criteria

- [x] Each of the 26 CONV013 calls (OutlookIntegration 15, SalesQuotation 11) has custom error handling that shows the user a clear message and logs the cause, or a register row saying why the default is right for that call
- [x] The changes go through WebCoQuote's gated workflow, never committed by the agent (WebCoQuote tooling rule)
- [x] A full-mode lint run with `lint-register.mjs --output` exits 0 for WebCoQuote

## Notes

Review 2026-11-05 (fresh context) of local branch ticket/SPB-181 (0868ab6, ae18a1a): no flow dropped or mis-wired (raw BSON compared). HIGH, pre-existing: javasource/encryption/actions/DecryptString.java:51 throws whenever prefix is not null, and all four DecryptString calls pass @Encryption.EncryptionPrefix ('{AES3}') - so every decrypt fails and no user can ever connect Outlook; the new handlers' 'the encryption key may have changed' text then sends admins into a loop. Fix (queued for the 11.12.2 lane after the WebCoQuote rollout): pass empty as the prefix in the four calls; then re-word. MEDIUM: the Callback wraps the app-side error as 'Microsoft didn't accept the sign-in', and on GetAccessToken's refresh path an app-side failure now deletes the user's stored connection (before, the rollback kept it) - make app-side failures keep the connection and show their own text.

Closed 2026-11-05: 6 Java calls in 5 microflows got custom handlers that log the real error; 5 REST calls were already custom; 15 calls keep default handling with a register row each. Full-mode lint exit 0. Review round 2 found the pre-existing DecryptString prefix bug (no user could ever connect Outlook) - fixed in 72edc56 (empty prefix in the four calls), plus an app-side message in the sign-in callback and keeping the user's connection on an app-side refresh failure; round-3 fresh-context review: no findings. Error check clean (planning/reviews/spb-181-evidence/ped-check-errors-round3.txt). Criterion 2: the model changes are committed only on WebCoQuote's LOCAL branch ticket/SPB-181 (0868ab6, ae18a1a, 72edc56), never on main and never pushed - Josh takes them through WebCoQuote's own workflow to the client. Not run in a running app.
