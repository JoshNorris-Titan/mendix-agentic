---
id: SPB-093
title: Decide whether to allow side-by-side Studio Pros on 11.12.6 and 11.15
type: spike
status: in-progress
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

This round covers 11.15.0 only (11.12.6 follows in a later round).

- [x] 11.15.0: two copies of Ameristar Orion X (spb-1115-proof and a second full copy, each with its own local bare remote holding refs/notes/mx_metadata) are set up with their own MCP and model ports, used by no other app, and named in apps.json.
- [x] 11.15.0: with the first copy open, the second launches; both answer at once, each MCP port served by its own Studio Pro with its own app (which-app.mjs PROVEN for each) and each model service answering on its own port.
- [x] 11.15.0: closing either copy leaves the other answering on its MCP and model ports.
- [x] 11.15.0: a joint launch (both started together) opens them one after the other under the version's launch lock, both PROVEN on their own ports, none MOVED.
- [x] 11.15.0: memory (free memory, Studio Pro working sets) is logged through every run into the evidence.
- [x] If the proof holds, 11.15.0 is added to SIDE_BY_SIDE_VERSIONS with tests updated and passing; if not, what failed is recorded here and nothing in the suite changes.
- [x] At the end both copies are closed, no .mpr.lock is left, and the 11.15.0 MCP port setting is back at 7790 (Settings.sqlite backed up first).
- [ ] 11.12.6: the same proof (later round).

## Notes

2026-12-11 (autonomous session, 11.15.0 round; Josh pre-approved recommended answers, so no Gate 1 or final approval). Decisions: A = spb-1115-proof, B = a robocopy of it at C:\Users\Josh\Mendix\spb-1115-proof-b with its own bare remote spb-1115-proof-b-remote.git (main and refs/notes/mx_metadata pushed; the workspace repo's origin set to DISABLED-proof-copy-b, never the team server). Ports no other app uses: MCP 7802/7803, model 8803/8804, review 8813/8814; apps.json gained ameristar-1115-a and ameristar-1115-b. A's .claude/mendix-project.json and .mcp.json were moved to 7802/8803 (token name ameristar-1115-a) for the proof and put back to 7790/8790 afterwards (originals in the evidence). Launches went through the suite's open-studio-pro.ps1 from this branch, with 11.15.0 in SIDE_BY_SIDE_VERSIONS, as SPB-049's acceptance did. Evidence: planning/reviews/SPB-093-evidence/ (run-log.txt, launch-*.txt, memlog.csv, setup.txt).
- Copies set up (setup.txt): B's bare remote holds refs/heads/main c25fde6 and refs/notes/mx_metadata 80eae55, the same as A's.
- Both open at once (launch-a-1.txt, launch-b-1.txt, run-log "A and B open"): B launched with A open, exit 0, no MOVED/WRONG/UNPROVEN. Listener table: pid 4400 serves 7802/MCP and 127.0.0.1:8803, pid 7720 serves 7803/MCP and 127.0.0.1:8804; which-app.mjs PROVEN for each; the model service on each port listed the app's 13 modules. Still the same 12 minutes later ("check 2"), and after Preferences Cancel and OK in A. As on 11.17, OK rewrote the whole row (port to 7802, B's app entry dropped) but moved neither server.
- Close either (run-log "after closing A", "after closing B"): with A closed, B still answered on 7803 and 8804 (PROVEN). A relaunched beside B (launch-a-2.txt, PROVEN), then B closed: A still answered on 7802 and 8803 (PROVEN). Each close wrote its own port back to the row; only the next launch reads that row, and it sets the port again.
- Joint launch (launch-joint-a.txt, launch-joint-b.txt): both started at 18:17:37Z. B logged "waiting: another launch of Studio Pro 11.15.0" until A answered (18:18:18), wrote 7803 at 18:18:20 and answered at 18:19:02. Both exit 0, then PROVEN on 7802/8803 (pid 812) and 7803/8804 (pid 6128).
- Same-app refusal (run-log): -WhatIf for B while it was open said REFUSE "already open (studiopro pid 6128)", exit 1. The shared log (studio-pro-11.15.0-log-excerpt.txt) has no pids; only "MCP server started on port <n>" names an instance, as on 11.17.
- Memory (memlog.csv, every 10 s, 11:56 to 12:19 local): low point 846 MB free, with commit at 8.6 GB, at 12:05:53, while B was starting with A and the other agent's 11.12.6 open. The largest 11.15 working set was 844 MB. Working sets were trimmed to about 100 MB while idle. The 1.5 GB free-memory launch check never refused.
- Code: launch.mjs SIDE_BY_SIDE_VERSIONS = ["11.15.0", "11.17.0"]; side-by-side.test.mjs covers 11.15.0, including another 11.15.0 open being no refusal and the same app open still being one. Docs: open-studio-pro SKILL.md, the comments in launch-core.ps1, open-on-start.mjs and planning/tools/open-app.ps1, and research-notes (md+html). Tests: side-by-side.test.mjs 22/22; open-app.test.mjs + apps.test.mjs 27/27.
- End state: both copies closed, no .mpr.lock in either, the 11.15.0 McpServerPort is back at 7790 (set-mcp-port.mjs backup Settings.sqlite.2026-12-11T18-19-46-448Z.bak), and no Studio Pro is running.
- Left open: 11.12.6 (the last box), and the release (version bump and CHANGELOG are left to the orchestrator).
