---
id: SPB-109
title: The suite reads the approved project settings and keeps the safety floor
type: story
status: in-review
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-109 — The suite reads the approved project settings and keeps the safety floor

## Context

Make the suite read the settings Josh approved in SPB-099 section 2, with their defaults, and hold
the precedence and safety floor from section 3. Decided in SPB-099 (2026-11-03); the record is `reviews/spb-099-proposal.html` and SPB-099's Notes.

## Acceptance criteria

- [x] Every field in the approved list is read through one shared settings reader, used by the hooks and the hands-off runner alike, with the approved defaults
- [x] The checkout default is "main" in every reader
- [x] The workspace backup runs only when `backup.autoPush` is on
- [x] The naming check applies only the rule set `naming.rules` names, and does nothing without one
- [x] `workflow.skip` and `workflow.steps` change what the gates do and what they're called, shown on a project that skips the written plan
- [x] The precedence and the safety floor are written in the suite's core instructions, and no project setting can turn a floor check off except the named ones
- [x] Tests cover the defaults and an existing-project settings file with nothing new set

## Notes

**Gate 1 approved (Josh, 2026-11-03)**, `reviews/spb-109-gate-1.html`, all three as recommended:
1. This ticket adds `backup.autoPush: true` and the naming rule set to Brookfield's and Ameristar's settings, so nothing changes for them.
2. The shipped shapes win and become the approved ones: `outward.forbid` / `outward.label` (for `wording.hideTooling` / `wording.label`) and `identity.marker` (for `checkoutMarker`).
3. `preflight.enabled: false` stays, as a named exception to the safety floor, and every session there says once that it is off.


From SPB-103 (2026-11-03): suite 1.2.0 already reads `review.pickLevel` ("after the build" | "plan"), `lint.register` (default `docs/lint-register.md`) and `cloud.proofOnDev` (default off), each straight from `.claude/mendix-project.json` in its own skill or script. It also reads `cloud.environments.dev` (default `Development`), a shape this ticket should confirm or change. Move these onto the shared reader. `screenDemo.dir` is still not read anywhere: `cloud-dev-proof` and `screen-demo` both use `Desktop\artifacts\recordings`.

SPB-105 (2026-11-03, suite 1.3.0) added settings the suite now reads: `preflight.enabled` (default true), `preflight.whenBehind` ("stop" | "warn"), `identity.modules`, `identity.marker` ({ path, contains }), `reservedPorts`. Include them in the approved list and its checks. Also: the first-write checks are part of the safety floor (a project can switch them off with `preflight.enabled: false`; decide whether that should be allowed).

**Decided while building (two-way doors, 2026-11-03):**
- The reader is `plugins/mendix-agentic/lib/settings.mjs`. It returns the file's own shape with every default filled in, plus `checkoutDir`, `mirrorDir`, `mprPath` and `problems`. A value of the wrong kind, or a block given as something else, falls back to its default and is reported. Session start names it, and a hands-off run refuses.
- `cloud.environments` keeps its shipped shape `{ dev, production }`: `dev` defaults to `"Development"` (shipped behaviour, kept), `production` to none (`check-logs` then falls back to `"Production"`). `outward.label` keeps its shipped default `"AI Generated Summary"`. Both differ from SPB-099's "none" because they were already in use.
- Kept settings that were read before this ticket but missing from the approved list: `gate1.output`, `mirror.mendixInstall`, `cloud.logEnvironment`, `cloud.appId`, `jira.cloudId`, `jira.todo`, `suite`.
- Only `plan` and `mirror` can be skipped. Gate 1 is the approval point, and build, review, verify and summary carry the floor and Josh's last look. Skipping `plan` drops the plan stop and the critic; the plan file is still written as the build's notes, because Gates 5 to 7 read it. In a hands-off run `plan` changes nothing, since Phase A's plan is what Josh approves.
- `naming.rules: "starter"` is the suite's `rules/naming.json`; any other value is a rules file relative to the workspace.

**Evidence (2026-11-03), files in `reviews/spb-109-evidence/`:**
- AC1, one reader with the approved defaults: every hook (`hooks/lib.mjs` `loadProject`), the authoring scripts (`scripts/lib/workspace.mjs` `readProject`), the cloud, lint, screen-demo and commit scripts, and the runner (`config.mjs`) read through `lib/settings.mjs`. The test "nothing else in the suite parses the settings file itself" walks the plugin; only the two scripts that rewrite the file are exempt. "an empty file gets every approved default" checks each default. Not yet read by any step: `jira.board`, `tests.unitFolder` (SPB-125). The starter's mirror scripts still read the file themselves (SPB-124).
- AC2, checkout "main": test "the hooks and the hands-off runner agree the checkout is main by default" (hooks, `readProject`, `config.mjs`). `projects.txt` shows each real project's checkout.
- AC3, backup: test "the workspace is pushed only when backup.autoPush is on". `brookfield.diff` and `ameristar.diff` add it for those two (`projects.txt`: both `true`).
- AC4, naming: tests "the check applies only the rule set naming.rules names" (none, `"starter"`, a project file) and "with no rule set named, a badly named write still gets its ledger entry and restore point".
- AC5, skip/steps on a project that skips the written plan: `C:\Users\Josh\Mendix\spb-109-proof` (throwaway app, `workflow.skip: ["plan"]`). `session-start-and-steps.txt` shows session start's note. `t1-gate1.txt` / `t2-approved.txt`: Gate 1 said approval is the go-ahead and went straight to the build with no plan stop, but skipped writing the plan file. That was fixed in Gate 1 and Gate 4's wording. `t3-gate1.txt` / `t4-approved.txt` (re-run): Gate 1 → Gate 2's quiet form (plan file written as notes, no stop) → Gate 4 built `MyFirstModule.MaxClosedItems` and stopped at the review-level pick. The throwaway now holds two proof constants, `MaxOpenItems` and `MaxClosedItems`, unsaved.
- AC6, core and floor: `plugins/mendix-agentic/core.md`. Test "no project setting turns a floor check off, except the named ones" runs guard-git, guard-handlers, before-write, error-gate and guard-reviewers against a file with every setting at its loosest plus invented off-switches, and checks that `commitVia: "studio-pro"` still leaves `vc_commit` denied in a session. Test "core: ..." checks it is under 5,000 characters and names both exceptions.
- AC7, tests: `plugins/mendix-agentic/test/settings.test.mjs` (12 tests). `tests.txt`: 142 pass, 0 fail.
- Fresh-context review (subagent, no session context) found 13: 4 medium, 9 low. Fixed: blocks given as non-blocks are now reported; runs honour `workflow.skip: ["mirror"]`; the settings command is documented as run from the workspace; `review.planCritic` and `commits.ticketKey` are read in Gates 2 and 7; the broken bytes in README and CHANGELOG; guard-git's backup line; the screen-demo, cloud-dev-proof and check-logs docs; a broken file gives a `<root>/main` checkout, not null; config reports the real problem first; the test gaps. Filed: SPB-124 (starter scripts) and SPB-125 (`jira.board`, `tests.unitFolder`). Recorded above: the two defaults that differ from SPB-099. `roleScreens` got a "Do this" line in the CHANGELOG; Brookfield and Ameristar have no runs, so nothing was added to their files.
