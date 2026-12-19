---
id: SPB-239
title: side-by-side test cleanup fails with EPERM under load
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

# SPB-239 — side-by-side test cleanup fails with EPERM under load

## Context

side-by-side.test.mjs test 'the port guard puts the port back' removes %TEMP%\mx-guard-* with rmSync, which fails with EPERM when the machine is busy (a file still held open). Seen in SPB-236's load run r2-load3. The cleanup should retry or tolerate a held file rather than fail the test.

## Acceptance criteria


- [x] Every side-by-side test stops the processes it started, and waits for them, before removing its temp folder (3b8c00ea, 96065f7b)
- [x] Temp-folder removal retries (10 tries) and logs instead of throwing (temp-helpers.mjs removeTemp)
- [x] A kill-then-remove probe that failed 15/15 with the old cleanup succeeds 15/15 with the new one
- [x] side-by-side passes alone (23/23) and with two copies at once (23/23 each)

## Notes

**Close-out (2026-12-18)**
- Evidence: planning/reviews/SPB-239-evidence/ (round 1 probe and runs); planning/reviews/SPB-241-evidence/round2-side-by-side-alone.txt, round2-side-by-side-concurrent-1.txt, -2.txt.
- Review: two no-context rounds. Round 1 found: the transaction test removed its folder right after killing the child (EPERM 30/30 in a probe, masking the real failure), other plain rmSync calls, children left running on failure, a silent catch in input-lock, a curly-quote nit; all fixed in 3b8c00ea. Round 2 found: a lock holder not stopped on the failure path in "a launch that can't get the lock in time", uia-hung withWindow leaking its folder on a throw, a cut-off "<pid> <hwnd>" line accepted, a misleading deadline message; all fixed in 96065f7b, re-checked by the orchestrator (parse test rejects "4242 98"; holders stopped in finally; one shared temp-helpers.mjs). Merged 1775bf7d; released in mendix-agentic 2.39.0 (2c24e59c). Full suite on merged main: 1077 tests, 1071 pass, 0 fail, 6 skipped.

