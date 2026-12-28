# Clearing 11 tickets: running notes (2026-12-28)

Josh's go (2026-12-28): an autonomous session on SPB-316, 317, 318, 323, 324, 325, 327, 328, 329, 332 and 333, recommended answers throughout, **one suite release and one starter release at the end, `release` moved by the orchestrator** (his answer, 2026-12-28).
Starting point: main 79d6c175, suite 3.7.0, starter 3.1.2.

**Left alone:** SPB-311 (another session on this machine; its full runs read this checkout's plugin files), 247/252 (Josh), 298, 277, 313, 263.

**Nothing under `plugins/` or `planning/tools/` is merged into main until SPB-311's full runs have ended** (`full37d` in that session's scratchpad).

## Builders (each in its own worktree and branch)
| Group | Tickets | Main files | Live |
|---|---|---|---|
| pages | 317, 318 | hooks/model-preflight, after-page-write, hooks.json, page-guard, role-visibility, pages.md | 11.15.0 or 11.16.1 |
| ledger | 329, 323 | hooks/lib.mjs, shared-file, after-tool, error-gate, park, error-check | none |
| scripts | 325, 324, 333, 332 | run-app, close-app, ui.ps1, start-record, set-aside, set-mcp-port, set-run-config, role-pages.test | 11.17.0 if the box shows |
| commits | 328, 327 | guard-handlers, direct-vc, vc-connection, save-app | 11.15.0 and 11.17.0 |
| starter | 316 | starter docs and skills | 11.17 or later, new app |

Studio Pro and the screen: one at a time, through the queue SPB-311's session uses too:
`node C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/lane.mjs screen SPB-<n> -- <command>`. Titan Time's Studio Pro (pid 7184) is never touched.

## Log
- 12:40: five builders launched about 11:55. Branches: spb-317-page-guard, spb-329-ledger, spb-325-scripts, spb-328-commits, spb-316-starter-java (worktrees `.claude/worktrees/agent-*`). SPB-311 is on run 1 of 3 and holds the screen queue; 317, 316, 328 and 325 wait in it for their live runs.
- Scripts group committed (6d36f8f7, bec50388, 8bc51706, e7123229): fresh review running before its live try, probes in scratchpad `review-325/`. Ledger group committed 36ea2541, 931e0324; not reported yet.
- **329 + 323 reported** (36ea2541, 7a33be67). Fresh review running, probes in scratchpad `review-329/`. 556 related tests: 553 pass, 3 fixed in the test helper; `combine-short` not finished.
  Fragment: Several hooks writing the list of documents that owe an error check at once no longer lose entries. A write made while another program holds the list is kept beside it and counts; if even that fails, Claude is told that the whole app owes a check. The error check counts a write from when it was really sent: a clean check made while a write was still held by the checks before it doesn't clear that write. *Must do:* nothing; restart sessions open in the same workspace so all of them use the lock.
  To file, maybe: a write sent but not returned can be cleared by a clean check 3 s or more after it was sent (read, not reproduced).
- **Scripts group (325, 324, 333, 332) review, round 1:** 0 high, 2 medium (the settings-file wait can make another writer's save fail and its test is flaky; old records aren't removed, only copies), 6 low. 332 met; 333 met with the flaky test; 325 met on stand-ins; 324 partly. All eight sent back to the same agent. `set-aside.test.mjs` still has to be run to the end.
- **329 + 323 review, round 1:** 0 high, 2 medium (a slow check can still clear a write let go meanwhile: 323 #1 partly met; `mx-check.mjs` and `check-all.mjs` don't see writes kept beside the list), 4 low. 329 met apart from that gap: 291 of 291 writes kept with 210 processes killed. All sent back, including a write sent but not returned (no separate ticket then).
- **SPB-311's run 1 of 3 failed** (12:47): only the screen-demo line-up test ("recorded under load"), 1988 pass. That is SPB-330's reopening trigger; Josh asked whether to reopen it and add it here. No answer yet.
- **329 + 323 fix round 1 done** (8c25305c, 9c78958c). Second fresh review running, probes in `review-329b/`. 354 of 354 related tests, combine-short 69 of 69; kill test 608 of 608 kept. after-tool at worst 27.3 s of its 30 s on the busy machine.
  Fragment, replacing the first: Several hooks writing the list of documents that owe an error check at once no longer lose entries. A write made while another program holds the list is kept beside it, and everything that reads the list counts it, `mx-check.mjs` and `check-all.mjs` too. If even that fails, Claude is told that the whole app owes a check. When several subagents wrote the same document, each is held up until it has a clean check. A clean error check clears a write only when the check was asked for after the write went out and came back. A write still held by the checks before it, or still on its way, stays on the list, and Claude is told to check again. One whose return was never noted counts as on its way for 50 seconds. *Must do:* nothing; restart sessions open in the same workspace so all of them use the lock.
  To file: "written since the last save" (`unsavedWrites`, `summary` in hooks/lib.mjs) still uses the time from before the pre-write checks: a write held during a save can look saved (read, not reproduced).
- **329 + 323 review, round 2:** 0 high, 3 medium (a timed-out write cleared too early; a refused or declined write blocks the next clean check for 50 s; two subagents on one document block each other's stop over and over), 5 low. Ordinary write, check, clear works at the first try on 11.12.6, 11.15.0, 11.17.0. 329 all met; 323 #2 not for refused writes. Last fix round sent; then rerun `review-329/` and `review-329b/` and merge.
- **Scripts group fix round 1 committed** (041a69a1, b6e3c951, 6fd03386, ef0397e1), not reported yet (waits for its live try). Second fresh review running, probes in `review-325b/`.
- **Scripts group review, round 2:** 0 high, 2 medium (a ticket parked after its run ended loses its copies; the settings backup is made while holding the write lock, so other programs' saves are refused more often than before), 7 low. 332 and 333 met; 325 met on stand-ins; 324 partly. 213 of 213 tests. Last fix round sent; then rerun `review-325/` and `review-325b/` and merge.
- **SPB-311's run 2 of 3 failed too** (14:38), the same line-up test only (drift 0.144 s against 0.1). It would block this release as well. Josh asked again whether to reopen SPB-330. Run 3 started 14:38.
- **329 + 323 last fix round** (3f5a9394, 6491696e). Orchestrator reran both reviewers' probes (scratchpad `verify329/`): all hold (525 of 525 writes kept with 194 processes killed; two subagents blocked once each, then let go; timed-out write held; ordinary write clears at once on 11.12.6, 11.15.0, 11.17.0), except after-tool with slow checks and a held lock: 26 to 33 s against its 30 s limit at 100% CPU. Sent back for that alone. The seven files the agent skipped, and set-aside, are running.
  Fragment change: "One that timed out, or was stopped or declined at the permission prompt, counts as on its way for 20 seconds after that; one whose return was never noted, for 50 seconds. One that a hook refused holds nothing up." and "each is stopped once for it, then warned".
- **329 + 323 accepted** (51a6db6b: the slow case 22.3 to 22.4 s, three runs by the orchestrator at 97% CPU; was 26 to 33). The seven files not rerun by the agent pass (127 of 127); set-aside still running. Merged into branch `integrate-2026-12-28` (worktree of that name), **not** main: main waits for SPB-311's run 3. Full tests run on the integration branch, then main takes it.
  Fragment, add: The hook after an error check ends in time on a busy machine, also with many documents on the list. Before, it could go over its 30 seconds, and its answer was lost.
- 15:39: SPB-311's session stopped its run 3 and freed the screen and main for this session. SPB-330 waits for Josh's answer. SPB-316 has the screen first; 317, 328 and 325 follow.
- **329 + 323 merged into main** (the integration branch is gone, not needed). Set-aside 56 of 56 too.
- SPB-328's code (521a6c78) in its first fresh review before its live run, probes in `review-328/`. Scripts group's last fixes are committed (2249c34b, 415ba15f, e660de4a), report to come.
