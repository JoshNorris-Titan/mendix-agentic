---
id: SPB-073
title: "Gate 5: the local build replaces the whole-app error sweep"
type: task
status: in-review
priority: P1
epic: 
estimate: S
assignee: josh
labels: [gate-5, error-check]
depends_on: []
requested_by: 
---

# SPB-073 — Gate 5: the local build replaces the whole-app error sweep

## Context

Gate 5 step 1 asked for ped_check_errors over the whole app. On 11.12.x that means naming every document; in a Titan Time Gate 5 run on 11.12.6, 7 batches of 20 (140 documents) timed out at the connection's 30-second limit and were re-checked one at a time. Every written document is already checked at Gate 3, and Gate 5 builds and starts the app for the unit tests; a local build refuses on any error in the app, so a clean build and start is the whole-app check. Spec from Josh, 2026-12-09.

## Acceptance criteria

- [x] `gate-5-prove` step 1 uses the local build and start as the whole-app check; `ERROR CHECK` reports the build's result; a failed build's errors are quoted and the ones this change caused are fixed.
- [x] Where running the app isn't allowed or there is no local run, the fallback checks the plan's documents and says the whole app was not checked.
- [x] The 11.15.x one-call form decided (recommendation and pick recorded in Notes).
- [x] No other text asks for the whole-app sweep as a Gate 5 step; the mentions kept are listed with why.
- [x] The Gate 3 after-write check, the Check ID handling and the safety floor are unchanged.
- [x] `instruction-texts.test.mjs` matches; the suite's tests pass.
- [x] CHANGELOG entry; released (tag, `main`, `release` branch).

## Notes

Josh's request (2026-12-09) gave the full spec and asked for a recommendation and a pick on the 11.15.x form,
so it stands as the approved Gate 1 for this ticket.

Worked in a separate worktree (`C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic-gate5`, branch `gate5-no-sweep`)
because another session had uncommitted 11.17 work (SPB-066..072) in the main checkout.

**11.15.x one-call form: kept, as the fallback only.** Recommended and picked: where Claude can run the app the build is
the check and the `{}` call adds nothing; where it can't, `{}` is one cheap call that still checks the whole app, so
dropping it would make 11.15.x as blind as 11.12.x for no gain. It is also how a refused build's errors get listed.

**Whole-app mentions kept, and why:** `hooks/lib.mjs` (describes the tool's argument shapes), `tested-limits.md`
(what 11.12.6's tool accepts), `restructure.mjs` (its own `mx check` after an apply), `design-options` ("never a
whole app": design scope), `lint-toolkit/reference/explore.md` (reading the `.mpr` for sweeps), `release-runbook`
(its own pre-release check), `view-entities-oql.md` (turning on OQL v2, a project-wide change at Gate 3),
`unattended-run.md` and the starter's `manual-steps.md` / scaffold skills (setup's Sitting B). None is a Gate 5 step.
`expressions-and-errors.md` keeps the 11.12.x sweep for those, now saying Gate 5 doesn't use it and recording the
Titan Time timeouts. Reworded: `studio-pro-authoring/SKILL.md`, `security.md`, `autonomous/reference/run.md` (its
one app start is Gate 5's error check), README's `allowRunApp` row.

**Evidence (2026-12-09):** released as mendix-agentic 2.22.0, cut from `mendix-agentic--v2.21.0` plus this change only
(main carries unreleased 11.17 work and SPB-063's probe script, whose input-lock test fails). Tag and `release` both at
`e46927b` (`git ls-remote`), merged into `main` as `eac79ff`. `node --test plugins/mendix-agentic/test/*.test.mjs` on
`e46927b`: 587 tests, 587 pass, 0 fail. Four fresh no-context review rounds; every finding fixed (hands-off runs start
once with `run-app.ps1` and never fall back; Josh is still asked to run the app for unit tests; each script output
the step names is checked against the script by the test).
