---
id: SPB-038
title: "Drop the shell's checkout-write check from the command guard"
type: chore
status: in-review
priority: P1
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-038 — Drop the shell's checkout-write check from the command guard

## Context

Josh, 2026-11-17: the guard's third rule (the shell writes nothing into a Mendix checkout) isn't protecting him from anything he's worried about and has become a blocker on things he wants to do. Remove it entirely. The mxcli-only-reads and mx-only-looks rules stay.

## Acceptance criteria

- [x] guard-exec.mjs no longer refuses Bash or PowerShell writes into a Mendix checkout; mxcli and mx model writes are still refused (including inside nested shells and literal stdin scripts)
- [x] checkoutWrites.allowedPaths is gone from settings, core.md, README and the lint toolkit; a leftover block in a project is ignored
- [x] Plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent and its findings dealt with
- [x] Released as mendix-agentic 2.12.0 (version, CHANGELOG, tag pushed)

## Notes

**Evidence (2026-11-17).** Shipped in mendix-agentic 2.12.0 (b295bbb, tag `mendix-agentic--v2.12.0` pushed). guard-exec.mjs 864 → ~475 lines: the checkout-write check, path resolution and `checkoutWrites.allowedPaths` removed; mxcli/mx refusals kept. `node --test plugins/mendix-agentic/test/*.test.mjs` → 517 pass, 0 fail (guard-exec.test.mjs 7/7, including a test that checkout writes now pass). Fresh no-context review found 5 items, all handled: (1) a shell fed stdin the guard can't read (`{ echo 'mxcli exec x'; } | bash`) lost its refusal with the checkout check, so now the whole command is checked for a literal mxcli write (`cat x.sh | bash` still passes; listed as a known gap); (2) dead `$(pwd)` special case removed; (3) README now says a leftover `checkoutWrites` is ignored; (4) stale known gaps in research-notes fixed; (5) acceptance criteria written.
