# Orchestration 2026-11-16 — access rule authoring (SPB-015..018)

Josh's answers: close Titan Time only if nothing unsaved; make an Ameristar proof copy for 11.15; full release (push main, tag, move release) pre-approved.

Order (strict, one Studio Pro lane): SPB-015 spike -> SPB-016 helper -> SPB-017 docs/gate-2 -> SPB-018 release.

| Ticket | State | Branch | Notes |
|---|---|---|---|
| SPB-015 | done, merged (62bb3fb) | | 464/464 tests on main |
| SPB-016 | done, merged (efcf00b) | | 483/483 |
| SPB-017 | review round 1 fixes (remove-rule, untested versions all-Josh, first rule, gate-2 widening, default None, drift test) | worktree-agent-a6370fa4e01121f76 @ d70860a | |
| SPB-018 | waiting | | |

Changelog fragments:
Follow-ups to file:
- SPB-015 fragment: probe-access-rules.mjs; tested-limits/security per-version table. Projects do nothing.
- Follow-ups: (a) 11.15 proof copy without git remote -> "Oops: system property" + MCP 400; give a local bare remote — note in proof-copy instructions. (b) lint-register:194 / open-on-start:354 failed under full run, pass alone on main (33/33) -> likely load flake; file if it recurs. (c) Josh deletes ZZ_ test entities on throwaway + tt-proof, and C:\Users\Josh\Mendix\spb-015-proof.
- Follow-up: open-app.ps1 should click Studio Pro 'Sign In Later' automatically (needed every throwaway launch); script in scratchpad signin-later.ps1. SPB-016 live run passed (944252e).
