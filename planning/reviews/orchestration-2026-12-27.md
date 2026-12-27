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
