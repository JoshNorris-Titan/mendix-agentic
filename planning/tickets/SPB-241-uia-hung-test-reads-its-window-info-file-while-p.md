---
id: SPB-241
title: uia-hung test reads its window info file while PowerShell may still be writing it
type: bug
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: [tests]
depends_on: []
requested_by: 
---

# SPB-241 — uia-hung test reads its window info file while PowerShell may still be writing it

## Context

plugins/mendix-agentic/test/uia-hung.test.mjs line 24 (wpfWindow) reads w.info as soon as the file exists, while the PowerShell child that writes it may still have it open. Under load (full suite run 2 of SPB-238/239 round 1) this gave EBUSY and the test 'a Find-Uia inside another one's filter waits no longer than the outer search's deadline' failed; the file passes 6/6 alone. Fix: retry the read until it parses, with a deadline.

## Acceptance criteria


- [x] uia-hung reads the test window's info file until it parses as a whole "<pid> <hwnd>" line ending in a newline, every 100 ms for up to 10 s (477e003a, 96065f7b)
- [x] An EBUSY, a half-written file or a cut-off line counts as a failed try; a unit test covers CRLF, LF, cut-off, empty, garbage, pid 0 and three parts
- [x] At the deadline it stops the test window, removes its folder and fails naming the real wait and the last error
- [x] uia-hung passes alone (7/7) and with two copies at once (7/7 each); full suite 0 failures

## Notes

**Close-out (2026-12-18)**
- Evidence: planning/reviews/SPB-241-evidence/alone.txt, concurrent-1/2.txt, full-suite.txt, round2-uia-hung-*.txt, round2-full-suite.txt (1070 tests, 0 fail). The deadline path itself was checked by reading and by the reviewer's read-loop probe (EBUSY held 1.5 s: returned after 1559 ms; pid-only then full: returned after 783 ms).
- Review: two no-context rounds. Round 1 found: the transaction test removed its folder right after killing the child (EPERM 30/30 in a probe, masking the real failure), other plain rmSync calls, children left running on failure, a silent catch in input-lock, a curly-quote nit; all fixed in 3b8c00ea. Round 2 found: a lock holder not stopped on the failure path in "a launch that can't get the lock in time", uia-hung withWindow leaking its folder on a throw, a cut-off "<pid> <hwnd>" line accepted, a misleading deadline message; all fixed in 96065f7b, re-checked by the orchestrator (parse test rejects "4242 98"; holders stopped in finally; one shared temp-helpers.mjs). Merged 1775bf7d; released in mendix-agentic 2.39.0 (2c24e59c). Full suite on merged main: 1077 tests, 1071 pass, 0 fail, 6 skipped.

