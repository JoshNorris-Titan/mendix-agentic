---
id: SPB-032
title: On 11.12.2 sessions change and remove access rules themselves by retiring the old rule
type: spike
status: done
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

- [x] On the tt-proof copy (11.12.2), ways of changing a member's rights in place that SPB-015 never tried (null then set, replace the member entry, object value) are tried and recorded: all refused, nothing changed. Evidence: `planning/reviews/spb-032-evidence/1-null-then-set.txt`, `set-array-item.txt`, `set-object-value.txt`.
- [x] A workaround built only from operations 11.12.2 accepts is proven: retire the old rule (XPath `[false()]`, roles kept) and add a corrected copy; the error check stays clean right after and minutes later. Taking the roles off instead is recorded as failing ("No module role(s) selected"). Evidence: `4-swap.txt`, `7-helper-check.txt`, `8-false-xpath.txt`, `9-errors-later.txt`.
- [x] `access-rules.mjs` prints the retire calls on 11.12.2 for member rights, default rights and remove rule, passes over a retired rule when another rule also matches, and `check` passes on the result; the tests cover it and the version table reads Claude on 11.12.2. Live: plan, calls, check exit 0 on `Main.Assignment`'s Anonymous rule (`10-helper-plan.txt`, `11-calls.txt`, `12-helper-check.txt`).
- [x] `security.md`, `tested-limits.md`, `scripts.md`, `gate-2-plan` and the research notes say so.
- [x] Released as suite 2.7.0 after two fresh no-context reviews (6 then 3 findings, all fixed); plugin tests 511/511 (`13-suite-tests.txt`). Tag `mendix-agentic--v2.7.0`, main and release at 2f1509d.

## Notes

### Finding before any run (2026-11-16)
- Already answered by SPB-015's authoritative 11.12.2 run (`planning/reviews/spb-015-evidence/11.12.2-tt-proof.json`): the probe created `Main.ZZ_AccessItem` and its three baseline rules over MCP in that same session (setup steps "baseline rule R0..R2"), then the refused edits hit exactly those rules: `set defaultMemberAccessRights` on rule 1, `set one member's accessRights` on rule 0, and `remove rule` on index 3, the rule added minutes earlier by the "add rule" attempt. So 11.12.2 refuses these edits even on rules the session just created.
- The reopen case (AC 2) was not run: rules made in an earlier session are ordinary existing rules, and if same-session rules are locked there is no plausible reason older ones are not. Proposed: cancel, no suite change.

### Scope change (2026-11-16)
- Josh asked to remove the 11.12.2 "Josh's Studio Pro step" rule and proceed. SPB-032 grew from a check into the fix above.
- Titan Time stayed closed until its session finished; WebCoQuote likewise. tt-proof now holds test rules on `Main.Assignment` (retired `[false()]` rules and corrected copies for Consultant, ProjectManager, Anonymous): a proof copy, nothing to clean in the real app.

### Close-out (2026-11-16)
- Discovered: no new suite work. The real Titan Time change (PreApprovedHoursPM/Customer to None in the Consultant and Anonymous rules on Main.Assignment) belongs to that project's own session once it has 2.7.0; tt-proof lacks those fields.
- Invalidated / deferred: none of SPB-013, 014, 020, 031 is affected. No decision records exist.
