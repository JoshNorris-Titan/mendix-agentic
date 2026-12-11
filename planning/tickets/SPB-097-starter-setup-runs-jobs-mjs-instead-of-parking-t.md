---
id: SPB-097
title: Starter setup runs jobs.mjs instead of parking the scheduled events
type: story
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: [starter]
depends_on: []
requested_by: 
---

# SPB-097 — Starter setup runs jobs.mjs instead of parking the scheduled events

## Context

From SPB-054 (2026-12-10): a starter setup run has no model service (the workspace template has no autonomous.app/modelPort) and skips Gate 1, so model.mjs's write gate refuses jobs.mjs and the events are parked under Sitting B6. Give setup the model service and a write approval for setup (new-mendix-project SKILL.md, scaffold-workspace).

## Acceptance criteria

- [x] **Model service settings.** `scaffold-workspace` switches the suite's model-service settings on for a new app
      (the suite's `autonomous/scripts/setup.mjs` from the workspace root), so `.claude/mendix-project.json` has
      `autonomous.app` and `autonomous.modelPort` (`mcpPort + 1000`), and the suite's launch plan (`launch.mjs`) for
      that workspace starts the model service. Proven on a temp workspace filled from the starter's template.
- [x] **Studio Pro opened with the model service.** The Studio Pro Josh opened at the kickoff has no model service, so
      setup reopens it once through the suite before Sitting A: `revive.mjs --model-service` restarts a Studio Pro whose
      MCP answers but whose model service doesn't, and does nothing when both answer (or when the project has no
      model-service settings). Proven with a fake MCP server and a fake model service, dry runs only.
- [x] **A setup write approval.** A new suite command `autonomous/scripts/setup-approval.mjs start|end|status` records
      it in `.claude/state/setup-approval.json`; while it holds, `writeGate()` (and so `model.mjs`, `jobs.mjs`,
      `restructure.mjs`, `gate.mjs 3`) passes in a session Josh drives. `start` refuses in a hands-off run, without
      `work/setup.md`, once any ticket work exists, and after `end`.
- [x] **Narrowly scoped.** The setup approval never applies in a hands-off run (`MENDIX_AUTONOMOUS_RUN`); never once
      ticket work exists (a Gate 1 record, a plan in `work/plans`, a current ticket, or `MENDIX_TICKET`); not past its
      24-hour limit or after `end`; never for an app other than the workspace's own; and a malformed record counts for
      nothing. Every existing hand-session and hands-off gate test still passes unchanged.
- [x] **jobs.mjs runs in setup.** With fakes only (a temp workspace, a temp `LOCALAPPDATA` token, a fake model service):
      `jobs.mjs event-new Core.ChangeLog_Prune …` (the starter's own line) is refused before `start` and after `end`, and
      writes the event (read back) while the setup approval holds.
- [x] **Starter docs.** `new-mendix-project` starts the approval after step 1 and ends it after the final pass;
      `scaffold-workspace` runs `setup.mjs` and `revive.mjs --model-service`; `scheduled-jobs.md`, `manual-steps.md`
      and `scaffold-core-module` say setup runs `jobs.mjs` itself, with Sitting B6 only as the fallback when the model
      service can't be reached. A starter test keeps those commands present and runnable.
- [x] **Suite docs.** `autonomous/reference/tools.md`, `approvals.mjs`'s header and `open-studio-pro` (revive) describe the
      setup route and its limits.

## Notes

2026-12-11 (autonomous session; Gate 1 and final approval skipped, recommended answers pre-approved):

- Decision 1, the model service settings: scaffold-workspace runs the suite's `setup.mjs` (one writer for the
  `autonomous` block: app = kebab-case name, modelPort = mcpPort + 1000, reviewPort 8810; also pre-approves the
  `mendix` server and makes `work/tickets/`). Alternative not taken: an `autonomous` block in the starter's
  `mendix-project.json` template (a second place that has to agree with setup.mjs's defaults).
- Decision 2, Studio Pro with the model service: the Studio Pro Josh opens at the kickoff has none, so
  `revive.mjs --model-service` reopens it once, in scaffold-workspace check 3, before Sitting A (nobody working in
  it; a new or downloaded app has nothing unsaved). It reuses revive's close/reopen path and checks. Alternatives
  not taken: have Josh open the app through the suite at the kickoff (one more step for him); reopen just before
  step 6 (Josh may be in Sitting A by then).
- Decision 3, the write approval: `approvals.mjs setupGate`, recorded by the new `setup-approval.mjs start|end|status`
  in `.claude/state/setup-approval.json`. It passes `writeGate()` only in a session Josh drives, only for the
  workspace's own app, only while `work/setup.md` exists and no ticket work exists (Gate 1 record, plan, current
  ticket, MENDIX_TICKET), for at most 24 hours from its last `start`, never after `end`. `start` refuses in a
  hands-off run, without the ledger, with ticket work, after `end`. Alternatives not taken: a `jobs.mjs`-only
  approval (the move into `997. Scheduled Events` is `restructure.mjs`, and setup's other model-service scripts
  would still park); a synthetic Gate 1 record and plan for setup (looks like ticket work, outlives setup);
  no time limit (a forgotten approval would stay open until the first ticket). Known limit, the same as the Gate 1
  record's: the record is a file a session could write by hand; the gate stops slips, not a determined session.
- Code: 8b6b9ad (suite: approvals.mjs setupGate/startSetupApproval/endSetupApproval/ticketWork, setup-approval.mjs,
  revive.mjs --model-service + modelPing, tests), e59fcc1 (starter docs: scaffold-workspace step 5.4 and check 3,
  new-mendix-project, manual-steps.md, scaffold-core-module + scheduled-jobs.md, README; suite docs tools.md,
  open-studio-pro SKILL.md; docs/starter-decisions.md; starter test).
- Evidence (planning/reviews/SPB-097-evidence/), fakes and temp folders only, no Studio Pro opened:
  - Criterion 1: `starter-tests.txt`, "the suite's setup.mjs, as scaffold-workspace runs it, gives a new app the
    model-service settings…": template alone gives launchSettings modelApp null; after setup.mjs, autonomous.app
    "orion-x", modelPort 8790, launch modelApp/modelPort set, no automation-mode args.
  - Criterion 2: `revive.test.txt`, four `--model-service`/modelPing tests: both answer → exit 0, nothing looked up;
    MCP answers but no token / a token on another port / nothing listening → dry run names pid 4242 for a reopen
    through open-studio-pro.ps1; a launch refusal closes nothing; without the flag the same Studio Pro is fine;
    no settings → exit 2; a wrong token is not an answer. The 8 existing revive tests unchanged and passing.
  - Criteria 3 and 4: `setup-approval.test.txt` (4 tests): start/status/gate.mjs 3 "for setup", `--app other`
    refused; start refused without the ledger, in a hands-off run, with MENDIX_TICKET, with a Gate 1 record, after
    end; the gate closed in a hands-off run, with each kind of ticket work, past 24 h, claiming > 24 h, for another
    app, another scope, a future start, malformed JSON, and once the ledger is gone. `suite-regression-tests.txt`:
    six-gates (the existing hand-session and hands-off gate tests), instruction-texts, core, input-lock,
    model-token, 63/63.
  - Criterion 5: `setup-approval.test.txt`, last test: the starter's own `jobs.mjs event-new Core.ChangeLog_Prune …`
    line against a fake model service with a temp LOCALAPPDATA token: refused before start (nothing posted), writes
    and reads back the event (Server, disabled, daily 04:00) after start, refused for another app's token, in a
    hands-off run, and after end; one post in all.
  - Criterion 6: `starter-tests.txt`, "setup's skills reopen Studio Pro…" and "the scheduled events are parked
    only when jobs.mjs is still refused…"; the existing starter tests 12/12 still pass (15/15 with the new file).
  - Criterion 7: tools.md "A new app's setup", approvals.mjs header, open-studio-pro SKILL.md `--model-service`.
- Live proof still owed (not run: the box's one Studio Pro slot is taken): on the throwaway, a copy of a starter
  workspace with the autonomous block, Studio Pro opened by hand (no model service), then
  `revive.mjs --model-service` (expect one close and reopen, then `model service answering`), `setup-approval.mjs
  start`, the scheduled-jobs.md commands for `Core.ChangeLog_Prune`, `mx check` 0 errors, `setup-approval.mjs end`,
  and `jobs.mjs event-new` refused after.

Review round 1 (no-context reviewer, 67face0..ea0fade; no blocker), fixed in round 2:
- 1 revive's model-service check is as patient as MCP's (3 tries, 20 s apart), before deciding to close and again
  after the reopen (`pingModelPatiently`). 9b9f704's parent c9e6b6e.
- 2 a resume runs `revive.mjs --model-service --dry-run`, and reopens for real only while the ledger shows Sitting A
  not handed out (nobody can be in that Studio Pro, nothing asked); after that, items needing the service wait for
  the final pass, which runs `revive.mjs --model-service` after Josh says Sitting B is done. 9b9f704.
- 3 any `ended` key ends the approval ("", false, 0, null too); a record that is there but doesn't read closes the gate
  and makes `start` refuse (it may be an ended one); records are written to a temp file and renamed. 9167a84.
- 4 a future-dated record says "dated in the future". 9167a84.
- 5 and 6 `setup.mjs` takes its app id and ports from the new `setup-ids.mjs`: a default another workspace beside it
  (or a model-service token on the machine) uses moves on (`orion-x-2`; mcpPort 7810 gives modelPort 8810 and
  reviewPort 8811); a given one that collides is refused with nothing written; values kept from an earlier setup
  refuse only on a clash inside the workspace, else a note. Known limit: workspaces not beside this one are seen only
  through their token files. 2ae8f32, 4bec44d.
- 7 in the MCP-answers path the Studio Pro is closed only when app-identity's `proveApp` (lock and port) proves it is
  this app's, and it is the holder; a stale lock or another process on the port refuses. c9e6b6e.
- 8 the worst case is computed in code (`reviveWorstCaseS`: about 28 minutes, 32 with `--model-service`, every wait at
  its limit) and the revive header, open-studio-pro, scaffold-model-structure and scaffold-workspace quote it; a test
  keeps them equal. c9e6b6e.
- 9 docs/starter-decisions.md says what the `autonomous` block changes in a starter workspace. 18e3b3f.
- Evidence: planning/reviews/SPB-097-evidence/round2-*.txt: setup-approval 5/5, setup-ids 4/4, revive 16/16,
  starter 15/15, suite regression (six-gates, settings, input-lock, side-by-side, instruction-texts, core,
  model-token) 99/99.

Review round 2 (no-context reviewer, ea0fade..5d5fa4a; no blocker), fixed in round 3:
- 1 the final pass never force-closes: Sitting B tells Josh to save first; the final pass runs `revive.mjs
  --model-service --dry-run`, and if it would close Studio Pro asks Josh to confirm his work is saved (or close it
  himself), then runs `revive.mjs --model-service --no-force`. `--no-force` (revive `polite`, locked-launch `polite`,
  closeScript `polite`) asks Studio Pro to close and, if it is still open after 20 s, prints NOT-CLOSED, stops nothing,
  reopens nothing and says to hand it to Josh. 277855b, 0e0a798.
- 2 every port (given, kept, default) is a whole number 1024-65535 again; a kept 80 or "x" and mcpPort 65000 refuse
  with nothing written. 455d040.
- 3 end wins for good: `end` first creates `.claude/state/setup-approval.ended` (exclusively); `start` and the gate
  honour it before reading the record, and a `start` that finds it after its own write marks the record ended and
  refuses. 6a02f81.
- 4 setup-ids: a neighbour whose settings don't read is avoided by its text (quoted values, port-like numbers) with a
  note; given and kept `--app` and given ports are checked against token files (name and port); this workspace's own
  token is its own, and `--off` keeps the id in `.claude/state/autonomous-app` so on-again keeps it; `--app` must
  name a token file (probe: `../evil` was accepted). 455d040.
- 5 the record's rename is retried on EPERM/EBUSY/EACCES; `end` still ends through the marker when the record can't
  be rewritten (probe: record held open → end exit 0, status closed), and when even the marker can't be made it says
  it is NOT ended and exactly what to do (tools.md too). 6a02f81.
- 6 `reviveWorstCaseS` counts the reopen at REOPEN_TIMEOUT_MS: about 36 minutes, 40 with `--model-service`; docs
  follow through the existing test. 277855b.
- 7 the ledger must be a file; only full ISO times count; `.JSON` Gate 1 records count; a blank MENDIX_TICKET isn't
  ticket work; string ports and `reservedPorts` count; scaffold-workspace's paragraph split; starter-decisions says
  what setup.mjs does. 6a02f81, 455d040, fb8aec5, the MENDIX_TICKET commit.
- Evidence: planning/reviews/SPB-097-evidence/round3-*.txt: setup-approval 8/8, setup-ids 8/8, revive 18/18,
  starter 15/15, suite regression (six-gates, settings, input-lock, side-by-side, open-on-start, instruction-texts,
  core, model-token) 124/124; round3-reviewer-probes.txt is the reviewer's four probes re-run (the approval probe's
  last part stops on purpose: after its own `end`, `start` is now refused for good).

### Review round 3 (5d5fa4a..ae55a51), fixed in round 4

No blocker; the end marker, `--no-force` and the final pass held.

- 1 a given `--app` equal to this workspace's own id is still refused when a neighbour (readable, or by its broken
  text) has it; only this workspace's own token is exempt (probe P1/P1b: exit 1, "already B's app"). 823bfee.
- 2 `--off` keeps the ports beside the id (`.claude/state/autonomous-app` is now JSON: workspace, app, modelPort,
  reviewPort); on again they are kept values, with a note when this app's own token is on another port (probe P2:
  9100/9101 kept). 823bfee.
- 3 that record counts only for the workspace whose full path it records; a copy made elsewhere takes nothing from it
  and notes it, so the original's token keeps its id (probe P3: note, app "copy"). 823bfee.
- 4 the record's id must name a token file (APP_NAME, no ".."), otherwise it is ignored with a note; a plain-text
  record doesn't read and is ignored with a note (probe P4: app "a"). 823bfee.
- 5 after `end`, writeGate's fix says setup's approval has ended for good and model writes wait for a ticket's Gate 1
  approval and plan. 6082613.
- 6 a second `end` keeps the first ended time (probe A: same time after end 2). 6082613.
- 7 `reviveWorstCaseS({ handsOff })` adds the hands-off run's own close (120 s); the header and open-studio-pro SKILL
  say 36/40 is the starter's path and a hands-off run's close adds 2; the doc test checks both. 68bd42c.
- Evidence: planning/reviews/SPB-097-evidence/round4-*.txt: touched tests (setup-ids 9, setup-approval 9, revive 18)
  36/36; regression (six-gates, settings, input-lock, instruction-texts, starter setup-model-service) 57/57; the
  reviewer's two probes re-run (round4-reviewer-probe-*.txt).

### Live proof and close-out (2026-12-11)

The live proof owed above was run on the 11.12.6 throwaway made starter-style in place (commit c16e74a; restored after):
`planning/reviews/SPB-097-evidence/live-notes.txt` and `live-00..05-*.txt`. No bug found. Release: shipped in mendix-agentic 2.28.0 and mendix-starter 2.3.0 (tags `mendix-agentic--v2.28.0`, `mendix-starter--v2.3.0`, commit 086160c; `git ls-remote origin refs/heads/release` = 086160c3; CHANGELOG entries in `plugins/mendix-agentic/CHANGELOG.md` 2.28.0 and `plugins/mendix-starter/CHANGELOG.md` 2.3.0). Full suite on main: `planning/reviews/release-2.28.0/full-suite-main.txt` 867 tests, 861 pass, 0 fail, 6 skipped. Session log: `planning/reviews/orchestration-2026-12-10.md`. Each diff reviewed by fresh no-context reviewers over several rounds (rounds above).
- Criterion 1: `starter-tests.txt` / `round3-starter-tests.txt` (setup.mjs gives autonomous.app, modelPort = mcpPort + 1000, launch plan has modelApp); live `live-00-setup.txt`: setup.mjs exit 0, launch.mjs plan modelApp spb-throwaway, modelPort 8796.
- Criterion 2: `revive.test.txt` / `round3-revive.test.txt` (18/18); live `live-01-open-by-hand.txt` (opened by hand, no model service) and `live-02-revive-model-service.txt`: one close, one reopen with --web-server-port=8796, "model service answering on 8796", exit 0 in 2 m 49 s; a second run did nothing. `live-03-revive-no-force.txt` + two screenshots: `--no-force` with an unsaved edit stopped nothing, exit 1, Studio Pro left at its save prompt.
- Criteria 3 and 4: `setup-approval.test.txt`, `round4-touched-tests.txt` (36/36) and `round4-regression-tests.txt` (57/57, existing gate tests unchanged); live `live-04` (status closed and event-new REFUSED before start; start exit 0) and `live-05-setup-approval-end.txt` (after end: status closed, event-new REFUSED "ended for good", start REFUSED).
- Criterion 5: `setup-approval.test.txt` last test (fake model service); live `live-04-setup-approval-and-event.txt`: event-new exit 0 (daily 04:00, Server, disabled), restructure moved it into "Core/997. Scheduled Events", `mx check` 0 errors.
- Criteria 6 and 7: `round3-starter-tests.txt` (15/15, the commands kept present and runnable); docs in `new-mendix-project`, `scaffold-workspace`, `scheduled-jobs.md`, `manual-steps.md`, `scaffold-core-module`, `autonomous/reference/tools.md`, `approvals.mjs` header, `open-studio-pro` SKILL.md (commits listed above); shipped in the CHANGELOG entries named above.
- Follow-ups filed: SPB-139 (final-pass docs, the save prompt), SPB-140 (reviewPort 8810 across workspaces), SPB-141 (app-run through run-app.ps1 on a starter workspace), SPB-142 (one full setup with starter 2.3.0), SPB-143 (research-notes entry, ready). Related, already open: SPB-132 (tie `start` to a starter setup in progress).
