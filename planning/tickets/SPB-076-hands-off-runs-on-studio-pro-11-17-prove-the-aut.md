---
id: SPB-076
title: Hands-off runs on Studio Pro 11.17 — prove the autonomous loop end to end
type: story
status: done
priority: P2
epic: SPB-066
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-076 — Hands-off runs on Studio Pro 11.17 — prove the autonomous loop end to end

## Context

11.17 support (SPB-066) ships for interactive sessions. Hands-off runs (the autonomous skill: commit.mjs, open-app, the review port, error gate, app run) have code paths for 11.17 but no end-to-end run, so they stay behind --unproven. Until this is done, a project on 11.17 runs tickets interactively.

## Acceptance criteria

- [x] A hands-off run (`run.mjs <ticket> --unproven`) on an 11.17 proof copy goes from plan to a pushed ticket branch with no Josh step: Studio Pro opened by the suite, model writes as scripts, error gate, app run, `commit.mjs` committing and pushing through the connection
- [x] Anything the run trips on is fixed or ticketed
- [x] 11.17.0 is added to `PROVEN_VERSIONS` (config.mjs) in a release, so `--unproven` is no longer needed

## Notes

**Close-out evidence (2026-12-09, autonomous session).** Commits a2d0689 and b580415, merged and released in 2.24.0. Released in 2.24.0 (tag `mendix-agentic--v2.24.0`, commit `95b9b92`; `release` moved to `95b9b92`, checked with `git ls-remote`).
- (1) `run.mjs AOX-1176 --branch --unproven` on the 11.17 Ameristar proof copy (spb-072-proof), worktree code loaded with --plugin-dir: the suite opened Studio Pro, wrote by script, error check clean and mx check 0 errors, app ran, commit.mjs committed and pushed through the connection: "run done: ticket/AOX-1176 pushed at f2b065d99e"; the proof's bare remote has the branch and the 11.17.0 mx_metadata note. Evidence: `planning/reviews/spb-076-evidence/` (run-aox1176.log, git-proof.txt, session logs).
- (2) Fixed: Gate 4's workflow refused (kickoff now allows only `Workflow(mendix-agentic:model-review)`, control test in workflow-allowed-tools.txt); app on :8082 not :8080 (`.claude/state/app-url`, cleared on start/stop); page.mjs BOM and relative summaryFile. Ticketed: SPB-081 (Gate 5 green with NO-PASSWORD), SPB-082 (proof workspace setup), SPB-083 (approval hook blocks plan reads), SPB-084 (untrusted workspace ignores allow list).
- (3) `PROVEN_VERSIONS` = 11.12.6, 11.12.2, 11.17.0 (config.mjs, pinned by test), released in 2.24.0.
- No-context review: SPB-076 criteria met once released; findings fixed in b580415.
