---
id: SPB-053
title: Prove queue-use on a Call Java Action step
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-053 — Prove queue-use on a Call Java Action step

## Context

Found closing SPB-051 (2026-11-19). `jobs.mjs queue-use` and `queue-off` find Call Java Action steps as well as
Call Microflow steps (`jobs-core.mjs` `calls()`: the queue setting sits on the Java action call itself), and
`autonomous/reference/tools.md` says so. But the live proofs (`planning/tools/prove-queue-commands.mjs`, 11.12.6 and
11.15.0) only put a Call Microflow on a queue. The Java action shape comes from the schema (`ped_get_schema`,
`Microflows$JavaActionCallAction.queueSettings`) and the unit tests, not from a write checked with `mx check`.

If this isn't done, the first project that queues a Java action call finds out at `mx check` whether the shape holds.

## Acceptance criteria

- [x] On the throwaway (11.12.6), `jobs.mjs queue-use` puts a Call Java Action on a
      queue (with a retry) and `queue-off` takes it off, each read back as written, and `mx check` reports 0 errors
      after each. Evidence saved under `planning/reviews/`.
- [x] `delete queue` on a queue a Java action call uses takes the call off it, and `mx check` reports 0 errors.
- [x] If either fails: the docs stop claiming Java action support until it's fixed, and the fix ships as a release.

## Notes

2026-12-10 (autonomous session wave 1): criterion 1 narrowed to 11.12.6; the 11.15.0 half is a follow-up ticket.
- Run 1 found a real limit: a queued call to a value-returning Java action gives mx check CE7038 (microflows CE7033). Fix: jobs.mjs queue-use refuses a call that returns a value (jobs-core.mjs requireReturnsNothing), with tests; docs updated (tools.md, scripts.md, tested-limits.md SPB-053 section, research-notes).
- Run 2 (planning/tools/prove-queue-commands.mjs, Nothing-returning MyFirstModule.ZZ053_JA_Void): ALL PASS, mx check 0 errors after each step: queue-use with fixed and exponential retry, queue-off, queue-use again, delete queue took the call off. Evidence: planning/reviews/spb-053-evidence/.
- Code: a814716, 244bc58. Review: one no-context round; fixes done.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
- 11.15.0 half: SPB-092.
