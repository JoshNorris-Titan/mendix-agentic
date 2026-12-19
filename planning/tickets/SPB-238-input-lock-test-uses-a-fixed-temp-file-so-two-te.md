---
id: SPB-238
title: input-lock test uses a fixed temp file, so two test runs collide
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [tests]
depends_on: []
requested_by: 
---

# SPB-238 — input-lock test uses a fixed temp file, so two test runs collide

## Context

input-lock.test.mjs test 'revive's close step doubles every quote' writes %TEMP%\mx-q-probe.txt, a fixed name. Two test runs on one machine at once collide and one fails with ENOENT. Seen in SPB-236's load run r1-load1 (planning/reviews/SPB-236-evidence/).

## Acceptance criteria


- [x] The input-lock quote probe writes into its own mkdtemp folder per run, not a fixed %TEMP% file (4450af03)
- [x] Two and three copies of the test file at once pass (47/47 each in the round-2 review)
- [x] Its folder is removed with retries and never fails the test (removeTemp, 96065f7b)
- [x] The full plugin suite passes on merged main

## Notes

**Close-out (2026-12-18)**
- Evidence: planning/reviews/spb-238-evidence/; round-2 review runs alone.txt, concurrent-1/2.txt, triple-1..3.txt (47/47 each) in the reviewer's scratchpad folder review-g2; SPB-241-evidence/round2-input-lock-*.txt (18/18 alone and twice at once).
- Review: two no-context rounds. Round 1 found: the transaction test removed its folder right after killing the child (EPERM 30/30 in a probe, masking the real failure), other plain rmSync calls, children left running on failure, a silent catch in input-lock, a curly-quote nit; all fixed in 3b8c00ea. Round 2 found: a lock holder not stopped on the failure path in "a launch that can't get the lock in time", uia-hung withWindow leaking its folder on a throw, a cut-off "<pid> <hwnd>" line accepted, a misleading deadline message; all fixed in 96065f7b, re-checked by the orchestrator (parse test rejects "4242 98"; holders stopped in finally; one shared temp-helpers.mjs). Merged 1775bf7d; released in mendix-agentic 2.39.0 (2c24e59c). Full suite on merged main: 1077 tests, 1071 pass, 0 fail, 6 skipped.

