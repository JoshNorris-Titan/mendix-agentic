---
id: SPB-053
title: Prove queue-use on a Call Java Action step
type: task
status: in-progress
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

- [ ] On the throwaway (11.12.6) and `ameristar-proof` (11.15.0), `jobs.mjs queue-use` puts a Call Java Action on a
      queue (with a retry) and `queue-off` takes it off, each read back as written, and `mx check` reports 0 errors
      after each. Evidence saved under `planning/reviews/`.
- [ ] `delete queue` on a queue a Java action call uses takes the call off it, and `mx check` reports 0 errors.
- [ ] If either fails: the docs stop claiming Java action support until it's fixed, and the fix ships as a release.

## Notes
