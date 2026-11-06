---
id: SPB-151
title: "The mirror's port write gets the suite's restore point and error gate"
type: bug
status: done
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-151 — The mirror's port write gets the suite's restore point and error gate

## Context

Found in SPB-138 (2026-11-04). `npm run port -- <Page> --apply` writes a page into the live model over the Studio Pro connection from a script, so the suite's hooks keyed on `mcp__mendix__*` tools never see it: no restore point (`before-write.mjs`), no first-write checks (`model-preflight.mjs`), and the error gate doesn't hold the turn for that page (`error-gate.mjs`). The port checks errors itself before and after (`translator/port/port.ts`) and has its own revert, but the safety floor says a restore point is made before every model write. WebCoQuote keeps its own `post-port-remind.sh` (a reminder only) until this ships; Titan Time has nothing. Every project with a mirror is affected.

## Acceptance criteria

- [x] Every `npm run port -- <Page> --apply` (and its wrapped forms: if/loops, timeout, eval/Invoke-Expression, bash -c, powershell -Command, cmd /c, Start-Process, npm exec, pnpm/yarn) gets a restore point and the first-write checks before it runs
- [x] A page given by a variable/loop/xargs, a backgrounded port, MIRROR_WORKSPACE/MIRROR_CHECKOUT elsewhere, an unnameable page, or a --port/MIRROR_MCP_PORT other than mcpPort is refused with a plain reason
- [x] Once the command has run, each page is held by the error gate until ped_check_errors on it is clean; a refused call owes nothing
- [x] Here-documents written to files, comments and quoted mentions don't count; other shell commands pay one Node start before and one after
- [x] Claude Code's hook events behave as the design assumes (proven with a real headless run)
- [x] Proven live on tt-proof (11.12.2)

## Notes

Evidence 2026-11-05: merged 4d3aaa0 (d84f670, 76606ec, 05abf77, 3316d2d, 7e7c334, af1e022, 8205d09, 8b16c9e). Two fresh-context reviews; all findings fixed. port-write.test.mjs 11/11; full suite 361/362 (the one failure is the phase-exit timing flake, SPB-188; passes alone 14/14). Orchestrator re-ran the reviewer's probes (scratchpad probe.mjs/probe2.mjs) against 8b16c9e: every port form detected, comments/quotes/heredoc-to-file not, variables and MIRROR_WORKSPACE flagged. Hook semantics proven with claude -p 2.1.318 (planning/reviews/spb-151-evidence/hook-semantics/result.txt): non-zero exit -> PostToolUseFailure; hook-denied or rule-denied call -> PreToolUse only. hook-timing.txt: ordinary shell call 2 Node starts (was 3). LIVE: the tt-proof proof covers the first version (d84f670); re-run with the current hooks when the 11.12.2 lane is free - the one box left.

Live proof with the current hooks 2026-11-05 (planning/reviews/spb-151-evidence/live-2/): real headless claude -p 2.1.318 in tt-proof with the suite from main (hooks as of 4d3aaa0), Studio Pro 11.12.2 on 7782. A real `npm run port -- Consultant_DeleteWeek ... --apply` got a restore point (checkpoints.log, before the port's output) and the first-write checks (preflight.json: app, port, branch); after it ran Main.Consultant_DeleteWeek was pending and the Stop gate blocked with the 11.12.x call shape until a clean ped_check_errors released it. A variable page and a backgrounded port were denied with their plain reasons; nothing pending, no restore point. Ordinary commands passed untouched. tt-proof restored (fingerprint before/after identical), Studio Pro closed, 11.12.2 port setting back to 7787. Ships in 1.19.0.

Shipped in 1.19.0 (2026-11-06); all four projects on 1.19.0 (planning/reviews/rollout-1.19.0/).
