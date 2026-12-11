---
id: SPB-099
title: mf-build refuses a queued call to a value-returning microflow
type: story
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-099 — mf-build refuses a queued call to a value-returning microflow

## Context

Optional, from SPB-053 (2026-12-10): jobs.mjs queue-use now refuses calls that return a value (CE7033/CE7038), but mf-build.mjs can still write a queued microflow call that returns one; mx check then fails with CE7033.

## Acceptance criteria

- [x] `mf-build.mjs` refuses, before writing any payload (exit 2, "Nothing written."), a spec with a queued call to a microflow that returns a value (CE7033), naming what it returns; also a queued call with `out`, a called microflow it can't read, and a queued call with no port or no connection. A queued call to one that returns Nothing still builds.
- [x] Unit tests with a fake connection (11.12.6's read shape: `depth` refused, paths one level; 11.15's: a whole read leaves a Void return type out)
- [x] Proven live on 11.12.6 (throwaway) and 11.15.0 (Ameristar copy)
- [x] Docs say so: `scripts.md` (mf-build section), `tested-limits.md`, `research-notes.md`

## Notes

2026-12-11 (autonomous session; Gate 1 and final approval skipped by Josh's pre-approval, recommended options taken).

**Decision (recommended option):** check the called microflow's real return type over the Studio Pro connection
(read-only), not only the spec. A spec-only check could catch `out` on a queued call but not a value-returning
target. So with a queued call in the spec, mf-build now needs `--mcp-port` (or the workspace's `mcpPort`) and Studio Pro
open on the app; without them it refuses rather than guessing. `--compare` (writes nothing) doesn't check. Java action
calls aren't built by mf-build, so CE7038 doesn't apply here.

**Code.** New `skills/studio-pro-authoring/scripts/lib/mf-queue-check.mjs` (`queuedCalls`, `returnTypeOf`,
`queuedCallProblems`); `lib/mcp.mjs` `readProperties` (reads `/microflowReturnType` by path: on 11.15 a whole read
leaves a Void return type out, and 11.12.6 refuses `depth`; on 11.17 it reads the document). `mf-build.mjs` runs the
check after the version is known, before the 11.17 scripts and before `outline.json`/`ops.json`. The existing
`planning/tools/prove-mf-build-queue.mjs` now passes `--mcp-port`.

**Evidence.**
- Unit: `node --test plugins/mendix-agentic/test/mf-build.test.mjs` 12 pass, 0 fail
  (`planning/reviews/SPB-099-evidence/mf-build-tests.txt`); the SPB-099 tests fail on the old script (checked by
  swapping in `HEAD`'s `mf-build.mjs`: 6 of 12 fail, the SPB-099 and SPB-056 ones). `mf-lisp.test.mjs` 7 pass.
- Live (`planning/reviews/SPB-099-evidence/live-refusal.json`, from `prove-mf-build-steps.mjs`): on 11.12.6 and
  11.15.0 a queued call to `ZZ056_Helper` (Integer) → exit 2, "REFUSED ... returns an Integer; only a microflow
  that returns Nothing can run on a task queue (Studio Pro: CE7033)", nothing written; a queued call to
  `ZZ056_Void` built; `mx check` 0 errors afterwards.
- `prove-mf-build-queue.mjs throwaway` re-run with the port: PASS, 0 errors
  (`planning/reviews/SPB-099-evidence/mf-build-queue-throwaway.json`).
- Not run on 11.12.2 or 11.17.0. On 11.17 `returnTypeOf` reads the `microflowReturnType` shape seen in the SPB-070
  fixture, but the script-connection read path isn't tested end to end.

**Round 2 (2026-12-11, no-context review of 67face0..202ce43; no Studio Pro, docs only).** The refusal held on every
shape the reviewer probed (an 11.17 fixture included). Fixed: the docs no longer imply a queued call through
mf-build is still proven on 11.12.2 (SPB-055 proved the payload; the new by-path `/microflowReturnType` read is
unproven there, and on 11.17 end to end), and they say a spec with a queued call needs Studio Pro open and the port
even for `outline.json` / `create.lisp` (`scripts.md`, `studio-pro-11.17.md`, `mf-build.mjs` header,
`research-notes.md`). Evidence: `planning/reviews/SPB-099-evidence/round2-docs.txt` (diff and `mf-build.test.mjs`
12 pass, 0 fail).

**Round 2 live (2026-12-11).** On the 11.12.6 throwaway, the round-2 proof refused a queued call to an Integer-returning
flow with nothing written, and accepted one that returns Nothing: `planning/reviews/SPB-099-evidence/round2-live-refusal.txt`.

**Close-out (2026-12-11).** Release: shipped in mendix-agentic 2.28.0 and mendix-starter 2.3.0 (tags `mendix-agentic--v2.28.0`, `mendix-starter--v2.3.0`, commit 086160c; `git ls-remote origin refs/heads/release` = 086160c3; CHANGELOG entries in `plugins/mendix-agentic/CHANGELOG.md` 2.28.0 and `plugins/mendix-starter/CHANGELOG.md` 2.3.0). Full suite on main: `planning/reviews/release-2.28.0/full-suite-main.txt` 867 tests, 861 pass, 0 fail, 6 skipped. Session log: `planning/reviews/orchestration-2026-12-10.md`. Each diff reviewed by fresh no-context reviewers over several rounds (rounds above).
- Criterion 1 (refuses before writing, names the return type; Void still builds): `planning/reviews/SPB-099-evidence/live-refusal.json`: on 11.12.6 and 11.15.0 "REFUSED ... ZZ056_Helper returns an Integer; only a microflow that returns Nothing can run on a task queue (Studio Pro: CE7033)", nothing written; the `ZZ056_Void` queued call built. The `out` / unreadable target / no port / no connection cases: unit tests in `mf-build-tests.txt`.
- Criterion 2 (fake-connection tests, 11.12.6 and 11.15 read shapes): `mf-build-tests.txt` 12 pass, 0 fail (the SPB-099 tests fail on the old script); later rounds in `planning/reviews/SPB-056-evidence/round3-tests-and-probes.txt` 18 pass, 0 fail; full suite at release 861 pass, 0 fail.
- Criterion 3 (live 11.12.6 and 11.15.0): `live-refusal.json` (both versions), `mf-build-queue-throwaway.json` (`prove-mf-build-queue.mjs throwaway` with the port: ok, 0 errors), `round2-live-refusal.txt` (11.12.6, round-2 code).
- Criterion 4 (docs): `round2-docs.txt` (the diff); `scripts.md` (mf-build section, SPB-099 paragraph), `tested-limits.md` and `planning/research-notes.md` mention the CE7033 refusal and that it's unproven on 11.12.2 and 11.17.
- Follow-ups filed: SPB-137 (the check end to end on 11.17); 11.12.2 is in SPB-134.
