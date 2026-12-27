# Clearing 12 tickets: running notes (2026-12-27)

Josh's go (2026-12-27): an autonomous session on SPB-300, 304 to 312, 314 and 315, recommended answers throughout, **one suite release to `release` at the end**.
Starting point: main da98fd50, suite 3.6.0, starter 3.1.2.

**Left alone:** 247/252 (other machines), 263/267/285/287/298 (the Portal session and Josh at the keyboard), 277, 295, 313.

## Builders (each in its own worktree and branch)
| Branch | Tickets | Main files |
|---|---|---|
| spb-300-direct-commit | 300, 305 | lib/direct-vc, commit-outcome, studio-pro-versions; vc.mjs; sp-commit.ps1; after-vc |
| spb-312-combine-boxes | 312, 315, 306 | sp-merge.ps1, save-app.ps1, sign-in-box, close-app/close-save |
| spb-314-generated-files | 314, 307 | autonomous run/start/merge/commit/set-aside/start-record, approvals, run.md |
| spb-304-wrong-app | 304, 309 | vc-connection, after-tool, session-start, mpr-settle, launch.mjs, launch-core.ps1 |
| spb-310-upgrade-tests | 310, 311 | upgrade-studio-pro, upgrade-suite, tests |
| spb-308-version-questions | 308 | tested-limits.md, prove-version, LOOSE_HANDLERS |

Studio Pro and the screen: one at a time, through the scratchpad's `lane.mjs screen` queue. Titan Time's Studio Pro (pid 7184) is never touched.
Then: a fresh no-context review of each branch, fixes, merge, whole test suite, live checks, release, close.

## Log
- **314 + 307 reported** (a20dc162, one commit). 314: all three cases stay as they are, on purpose. Fresh review running. After merging: rebuild research-notes.html.
  Changelog fragment: starting the app in your own session (run-app.ps1, app-run.mjs) no longer blocks start.mjs/merge.mjs: rewritten action files are put back, with copies in
  `.claude/state/autonomous/session-set-aside/`; any other change still stops both; after merge.mjs has put files back, close and reopen Studio Pro before starting the app. The approval page
  and logs no longer say who approved (not known). The unproven note mentions `--unproven`. run.md's plan status passes the hook. 314 unchanged on purpose. Projects: nothing to do.
  Tickets to file: debugger error box makes run-app stop report failure and blocks close-app (11.12.9, once); session-starts/ and session-set-aside/ are never cleaned up.
- **314/307 review, round 1:** 1 high (a staged edit is thrown away by the put-back), 2 medium (an edit during a start, and a regeneration a committed model change needs, are put back), 3 low. 307 criterion 3 not met. Back with
  the same agent; probes in scratchpad `review-314/`, rerun them before merging.
- **314/307 round 1 fixed** (1e63c952): files are put back only when nothing is staged and the change is one Studio Pro is known to make (generated-text.mjs; all 50 files on all 16 versions fit). Live pass on 11.12.9. Second
  fresh review running. Fragment, replacing the first: `start.mjs`/`merge.mjs` no longer stop on action files that starting the app in your own session rewrote; they put them back and keep copies, only then; any other change
  still stops them; if merge.mjs put files back its last message says to close and reopen Studio Pro; an action file rewritten for a model change committed on its own is now part of the ticket's commit. Projects: nothing.
