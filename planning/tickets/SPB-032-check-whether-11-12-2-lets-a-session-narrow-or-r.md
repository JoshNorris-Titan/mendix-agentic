---
id: SPB-032
title: Check whether 11.12.2 lets a session narrow or remove an access rule it created itself
type: spike
status: in-review
priority: P2
epic: 
estimate: S
assignee: josh
labels: [studio-pro, security]
depends_on: []
requested_by: 
---


# SPB-032 — Check whether 11.12.2 lets a session narrow or remove an access rule it created itself

## Context

SPB-015 found that 11.12.2 (Titan Time, WebCoQuote, DataConnect, Purchasing) refuses removing a rule, changing default rights and changing one member's rights, so every access reduction there is Josh's Studio Pro step. It only tried rules that already existed in the model. If 11.12.2 accepts these edits on a rule added in the same session, sessions can at least fix their own rules before Josh sees them.

## Acceptance criteria

- [ ] On the tt-proof copy (11.12.2), `probe-access-rules.mjs` adds a fresh rule on a ZZ_ test entity, then in the same session tries: remove the rule, set `defaultMemberAccessRights`, set one member's `accessRights`. Each records accepted/refused, read-back and error check; raw output in `planning/reviews/spb-032-evidence/`.
- [ ] The same three edits are retried after Studio Pro is closed and reopened, to tell "new this session" from "created over MCP".
- [ ] `tested-limits.md` and `security.md` record the result; if any edit works, `access-rules.mjs` and `gate-2-plan` use it for rules the session itself added, and it ships as a suite release.
- [ ] tt-proof is left with no ZZ_ entity and a clean error check.

## Notes

### Finding before any run (2026-11-16)
- Already answered by SPB-015's authoritative 11.12.2 run (`planning/reviews/spb-015-evidence/11.12.2-tt-proof.json`): the probe created `Main.ZZ_AccessItem` and its three baseline rules over MCP in that same session (setup steps "baseline rule R0..R2"), then the refused edits hit exactly those rules: `set defaultMemberAccessRights` on rule 1, `set one member's accessRights` on rule 0, and `remove rule` on index 3, the rule added minutes earlier by the "add rule" attempt. So 11.12.2 refuses these edits even on rules the session just created.
- The reopen case (AC 2) was not run: rules made in an earlier session are ordinary existing rules, and if same-session rules are locked there is no plausible reason older ones are not. Proposed: cancel, no suite change.
