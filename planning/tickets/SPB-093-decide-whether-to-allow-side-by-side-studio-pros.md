---
id: SPB-093
title: Decide whether to allow side-by-side Studio Pros on 11.12.6 and 11.15
type: spike
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-093 — Decide whether to allow side-by-side Studio Pros on 11.12.6 and 11.15

## Context

From SPB-049 (2026-12-10): Josh chose '11.17 only until proven'. Repeat SPB-049's proof (two copies, own ports, close either, joint launch) on 11.12.6 and 11.15.0; if it holds, add them to SIDE_BY_SIDE_VERSIONS in launch.mjs.

## Acceptance criteria

Two rounds: 11.15.0, then 11.12.6.

- [x] 11.15.0: two copies of Ameristar Orion X (spb-1115-proof and a second full copy, each with its own local bare remote holding refs/notes/mx_metadata) are set up with their own MCP and model ports, used by no other app, and named in apps.json.
- [x] 11.15.0: with the first copy open, the second launches; both answer at once, each MCP port served by its own Studio Pro with its own app (which-app.mjs PROVEN for each) and each model service answering on its own port.
- [x] 11.15.0: closing either copy leaves the other answering on its MCP and model ports.
- [x] 11.15.0: a joint launch (both started together) opens them one after the other under the version's launch lock, both PROVEN on their own ports, none MOVED.
- [x] 11.15.0: memory (free memory, Studio Pro working sets) is logged through every run into the evidence.
- [x] If the proof holds, 11.15.0 is added to SIDE_BY_SIDE_VERSIONS with tests updated and passing; if not, what failed is recorded here and nothing in the suite changes.
- [x] At the end both copies are closed, no .mpr.lock is left, and the 11.15.0 MCP port setting is back at 7790 (Settings.sqlite backed up first).
- [x] 11.12.6: two throwaway copies (spb-throwaway and a full copy, each with its own local bare remote holding refs/notes/mx_metadata), with their own MCP and model ports, used by no other app, named in apps.json.
- [x] 11.12.6: both open at once, each PROVEN on its own MCP port with its model service on its own port; Preferences OK in one moves neither.
- [x] 11.12.6: closing either leaves the other answering (both ways); a joint launch runs one after the other, both PROVEN; the same-app refusal fires; memory logged.
- [x] 11.12.6: added to SIDE_BY_SIDE_VERSIONS with tests and docs; at the end both closed, no .mpr.lock, the 11.12.6 MCP port back at 7782 (Settings.sqlite backed up), the throwaway as it was.
- [x] Review of the 11.15 round folded in: the stale docs (open-studio-pro SKILL.md revive section, root CLAUDE.md) now say what the code does; the "each close wrote its port back" wording and the port guard not firing are recorded.

## Notes

2026-12-11 (autonomous session, 11.15.0 round; Josh pre-approved recommended answers, so no Gate 1 or final approval). Decisions: A = spb-1115-proof, B = a robocopy of it at C:\Users\Josh\Mendix\spb-1115-proof-b with its own bare remote spb-1115-proof-b-remote.git (main and refs/notes/mx_metadata pushed; the workspace repo's origin set to DISABLED-proof-copy-b, never the team server). Ports no other app uses: MCP 7802/7803, model 8803/8804, review 8813/8814; apps.json gained ameristar-1115-a and ameristar-1115-b. A's .claude/mendix-project.json and .mcp.json were moved to 7802/8803 (token name ameristar-1115-a) for the proof and put back to 7790/8790 afterwards (originals in the evidence). Launches went through the suite's open-studio-pro.ps1 from this branch, with 11.15.0 in SIDE_BY_SIDE_VERSIONS, as SPB-049's acceptance did. Evidence: planning/reviews/SPB-093-evidence/ (run-log.txt, launch-*.txt, memlog.csv, setup.txt).
- Copies set up (setup.txt): B's bare remote holds refs/heads/main c25fde6 and refs/notes/mx_metadata 80eae55, the same as A's.
- Both open at once (launch-a-1.txt, launch-b-1.txt, run-log "A and B open"): B launched with A open, exit 0, no MOVED/WRONG/UNPROVEN. Listener table: pid 4400 serves 7802/MCP and 127.0.0.1:8803, pid 7720 serves 7803/MCP and 127.0.0.1:8804; which-app.mjs PROVEN for each; the model service on each port listed the app's 13 modules. Still the same 12 minutes later ("check 2"), and after Preferences Cancel and OK in A. As on 11.17, OK rewrote the whole row (port to 7802, B's app entry dropped) but moved neither server.
- Close either (run-log "after closing A", "after closing B"): with A closed, B still answered on 7803 and 8804 (PROVEN). A relaunched beside B (launch-a-2.txt, PROVEN), then B closed: A still answered on 7802 and 8803 (PROVEN). Only B's close is shown changing the row (7802 to its own 7803); A's close changed nothing, because the row already said 7802 after A's Preferences OK. Only the next launch reads the row, and it sets the port again.
- Joint launch (launch-joint-a.txt, launch-joint-b.txt): both started at 18:17:37Z. B logged "waiting: another launch of Studio Pro 11.15.0" until A answered (18:18:18), wrote 7803 at 18:18:20 and answered at 18:19:02. Both exit 0, then PROVEN on 7802/8803 (pid 812) and 7803/8804 (pid 6128).
- Port guard (review of the 11.15 round): it never fired in these runs (no "guard: put back" line in any launch log). In the joint launch, B waited on the lock and wrote its port at 18:18:19.98Z, 1.7 s after A's last row save (log 12:18:18.29 local, "MCP Settings: Saved"), so the lock alone held. SPB-049's race (a row save landing after the other launch's write) didn't come up. The reviewer's probe (C:\Users\josh52\AppData\Local\Temp\claude\s\040752957511\scratchpad\review-m\probe-guard-1115.mjs) ran hold-mcp-port.mjs on a copy of the real 11.15.0 row: an overwrite was put back within about 105 ms.
- Same-app refusal (run-log): -WhatIf for B while it was open said REFUSE "already open (studiopro pid 6128)", exit 1. The shared log (studio-pro-11.15.0-log-excerpt.txt) has no pids; only "MCP server started on port <n>" names an instance, as on 11.17.
- Memory (memlog.csv, every 10 s, 11:56 to 12:19 local): low point 846 MB free, with commit at 8.6 GB, at 12:05:53, while B was starting with A and the other agent's 11.12.6 open. The largest 11.15 working set was 844 MB. Working sets were trimmed to about 100 MB while idle. The 1.5 GB free-memory launch check never refused.
- Code: launch.mjs SIDE_BY_SIDE_VERSIONS = ["11.15.0", "11.17.0"]; side-by-side.test.mjs covers 11.15.0, including another 11.15.0 open being no refusal and the same app open still being one. Docs: open-studio-pro SKILL.md, the comments in launch-core.ps1, open-on-start.mjs and planning/tools/open-app.ps1, and research-notes (md+html). Tests: side-by-side.test.mjs 22/22; open-app.test.mjs + apps.test.mjs 27/27.
- End state: both copies closed, no .mpr.lock in either, the 11.15.0 McpServerPort is back at 7790 (set-mcp-port.mjs backup Settings.sqlite.2026-12-11T18-19-46-448Z.bak), and no Studio Pro is running.
- Left open: 11.12.6 (the last box), and the release (version bump and CHANGELOG are left to the orchestrator).

2026-12-11, 11.12.6 round (same rules). Decisions: A = the throwaway C:\Users\josh52\Mendix\spb-throwaway (workspace = checkout). B = a robocopy at C:\Users\josh52\Mendix\spb-throwaway-b with its own bare remote spb-throwaway-b-remote.git (main 76d4404 and refs/notes/mx_metadata 0c772fd pushed). Ports: MCP 7804/7805, model 8805/8806; apps.json gained throwaway-1126-a and throwaway-1126-b. The throwaway's .claude/mendix-project.json had no autonomous block, so for the proof it got mcpPort 7804 and autonomous {app throwaway-1126-a, modelPort 8805}; it was put back afterwards. Evidence: planning/reviews/SPB-093-evidence/11.12.6/.
- Both open (launch-a-1.txt, launch-b-1.txt, run-log "A and B open"): pid 1536 serves 7804/MCP and 8805, pid 9100 serves 7805/MCP and 8806; which-app.mjs PROVEN for both; each model service listed 20 modules. Still PROVEN 11 minutes later. Preferences Cancel then OK in A moved neither; OK rewrote the row to 7804 and dropped B's entry.
- Close either (run-log): with A closed, B kept answering on 7805/8806. A relaunched beside B (pid 12404); with B closed, A kept answering on 7804/8805 (PROVEN). Only B's close changed the row (7804 to 7805); A's close found it already at 7804.
- Joint launch (launch-joint-a.txt, launch-joint-b.txt): both started at 18:36:20Z. B waited on launch-11.12.6.lock and wrote 7805 at 18:36:56, after A answered at 18:36:52. Both exit 0, then PROVEN (pids 4432 and 8368). No "guard: put back" line, so the port guard never fired.
- Same-app refusal: -WhatIf for B while it was open refused, exit 1. The shared log\11.12.6\log.txt has no pids; only "MCP server started on port <n>" names an instance (studio-pro-11.12.6-log-excerpt.txt).
- Memory (11.12.6/memlog.csv): free memory never fell below 2.53 GB; commit peaked at 6.4 GB; the largest working set was 630 MB. No other Studio Pro was open in this round.
- End: both closed, no .mpr.lock, 11.12.6 McpServerPort back at 7782 (backup Settings.sqlite.2026-12-11T18-37-50-356Z.bak), no Studio Pro running. The throwaway matches its baseline: git status, HEAD 76d4404, .mpr and project-settings.user.json hashes, and the restored config (throwaway-baseline.txt, throwaway-after.txt). The four proof model-token files under %LOCALAPPDATA%\mendix-agentic were removed.
- Tests: open-on-start.test.mjs and side-by-side.test.mjs used 11.12.6 as their example of a version that isn't side by side; they now use 11.12.2 (not proven; installed on the laptop only). side-by-side + open-on-start 47/47; open-app + apps 27/27.
- Review 2 (no-context reviewer on df87ae7..37ac4ea): revive.test.mjs and open-studio-pro.test.mjs used 11.12.6 as a version that is not side by side, or read the machine's real settings row. revive.test now uses 11.12.2; open-studio-pro.test's machine facts now pass knownMprs: [], so the real throwaway sharing 7796 can't add a warning. research-notes now says planning/tools/open-app.ps1 opens 11.12.6 beside another one, and the 11.12.6 wording no longer reads as a joint launch. Root CLAUDE.md now says the box's sign-in opener open-1112.ps1 closes every other 11.12.6 and writes the port without the launch lock. Tests: every test file under plugins/mendix-agentic/test and planning/tools naming 11.12.6, 11.15.0 or side by side (29 files) passes 407/407 (11.12.6/node-test-review2-matching-files.txt); revive.test.mjs 18/18 and open-studio-pro.test.mjs 13/13 on their own.
- 2026-12-11 close-out: shipped in mendix-agentic 2.29.0 (tag mendix-agentic--v2.29.0 = release = 689fa49; CHANGELOG 2.29.0). Full suite at 7245e55 (plugin, starter, planning tools, default concurrency): 867 tests, 861 pass, 0 fail, 6 skipped (planning/reviews/release-2.29.0/full-suite-main.txt). Fresh no-context reviewers M (11.15 round) and N (11.12.6 round) found no blocker after review 2 (7e2cf31); the orchestrator re-ran revive/open-studio-pro/side-by-side tests 53/53. Follow-ups: SPB-144 (box opener), SPB-145..148.
