SPB-151 live proof, second run (2026-11-06 05:46-05:52Z), with the CURRENT hooks: plugins/mendix-agentic at main 5de0831
(SPB-151 merged in 4d3aaa0; the hooks last changed in d6e6752, SPB-190). Titan Time proof copy C:\Users\Josh\Mendix\tt-proof,
Studio Pro 11.12.2, MCP 7782.

How: a real headless Claude Code session (claude -p 2.1.318, sonnet) started in tt-proof with the suite loaded from this repo
(--plugin-dir; the init line of stream.jsonl lists mendix-agentic 1.18.0 from the repo path and the mendix server connected).
tt-proof's own settings.json (Titan Time's old shim hooks) was left out with --setting-sources local, so only the suite's hooks
ran, plus log-hook.mjs, a silent logger. Exact command: run.sh. Prompt: prompt.txt. Full transcript with every hook's output
(--include-hook-events): stream.jsonl; readable digest: transcript-summary.txt. Every hook event with the ledger's pending pages
and the checkpoints.log line count at that moment: events.jsonl.
Studio Pro was opened directly on "main\Titan Timee.mpr" with --enable-automation-mode after set-mcp-port.mjs set 11.12.2's
port 7787 -> 7782 (port-set.txt), lock pid 57280, mcp-ping answered with the app open.

1. A real port gets a restore point and the first-write checks before it runs; afterwards the page is pending and the Stop gate
   holds until a clean ped_check_errors on it.
   - Step 6, `cd ui && npm run port -- Consultant_DeleteWeek --tsx ...DeleteWeek-edit.tsx --apply --i-have-a-gate --instance main`.
     PreToolUse 05:50:04.059Z; port-pre.mjs answered with the preflight's additionalContext ("The port writes
     Main.Consultant_DeleteWeek from a script ... run ped_check_errors on Main.Consultant_DeleteWeek yourself").
   - Restore point: checkpoints.log, 05:50:04.214Z, dc600eb1..., "npm run port --apply Consultant_DeleteWeek"; it is a commit in
     tt-proof/main. Taken before the port ran (the port's own output folder is stamped 05:50:06.760Z).
   - First-write checks: preflight.json at 05:50:05.325Z: "main is open in Studio Pro, pid 57280", "port 7782 is served by that
     same Studio Pro", "ticket/PRACTICE-5 is at the server's commit (d2b5013)".
   - The port ran in the foreground (task_started is_backgrounded:false), wrote the page (PORT OK, EDITED byte-exact).
     PostToolUse: after-tool.mjs said "Unchecked until ped_check_errors runs clean on them: Main.Consultant_DeleteWeek".
     events.jsonl: pending was [] at the port's PreToolUse and ["main.consultant_deleteweek"] from the next event on.
   - The model replied "steps done"; the Stop gate (error-gate.mjs) answered decision "block" naming Main.Consultant_DeleteWeek and
     the 11.12.x call shape. The model called ped_check_errors {"documents":[{"documentType":"Pages$Page","documentName":
     "Main.Consultant_DeleteWeek"}]} -> "No errors found."; pending went to [] (events.jsonl); the second Stop
     (stop_hook_active true) passed with no output and the run ended "finished". ledger-after.json: pending {}, one write recorded.
2. Refused forms are denied with their plain reason and leave nothing pending.
   - Step 3, page by a variable (`P=Consultant_DeleteWeek; cd ui && npm run port -- $P ... --apply`): port-pre.mjs denied:
     "The port's page is given by a variable, a loop or xargs, so the suite can't tell which page this write changes or hold the
     turn until it passes the error check. Run one port per page, with its Module.Page name written out ...".
   - Step 4, backgrounded (`... --apply --instance main &`): denied: "This port would run in the background, so the turn could go
     on (and an error check could run) before the write lands. Run npm run port --apply in the foreground and wait for it."
   - Both: PreToolUse only (no PostToolUse, the command never ran); step 5 printed the ledger with pending {} and no
     checkpoints.log in .claude/state (no restore point either: the refusal comes before before-write.mjs); events.jsonl pending []
     and checkpoints 0 through step 5.
3. An ordinary shell command passes untouched: step 1 `git -C main status --short` (and the cat/ls steps): every suite hook on
   PreToolUse and PostToolUse finished silent (transcript-summary.txt: "(silent, success)"), the command's output came back as is
   (" M .claude/lint-rules/example_microflow.star"), ledger and checkpoints unchanged.
   (Steps 7 and the last cat failed with "No such file": the session's shell stayed in ui/ after step 6's `cd ui`. They are reads;
   the ledger was read from events.jsonl and the state files instead.)

Restore of tt-proof:
- The page was ported back with the model's own TSX (restore-port.txt, PORT OK); a dry run then said NO-CHANGE
  (restore-dryrun.txt); the page's before-value in the proof write's ledger equals the live page after the restore (true), and
  pg_read_page matched the read taken before the run.
- Studio Pro closed politely (CloseMainWindow, no prompt, exited, lock gone). As in the first run (SPB-191), 11.12.2 had saved the
  writes to disk: "Titan Timee.mpr" and mprcontents/77/c3/77c348c5-....mxunit showed modified; both were restored with
  `git -C main checkout --`. .claude/state was replaced by the copy taken before the run; the three ui/out/ports folders the run
  made (f4be, 666e, 5659) were removed.
- tt-proof-before.txt vs tt-proof-after.txt (fp.sh: main HEAD and status, sha256 over the .mpr and every mprcontents file, ui HEAD
  and status, ui/out/ports, sha256 of every .claude/state file): identical except the ls trailing-slash formatting of the ports list
  (the same ten folders). The model files hash bdc2cc41... before and after. The pre-existing modified
  .claude/lint-rules/example_microflow.star in main was left as it was.
- Left by Studio Pro itself, outside the tracked model: main/.git/config rewritten at open (same remotes/branches), FETCH_HEAD,
  ignored caches (.mendix-cache, theme-cache, project-settings.user.json); and the restore point's own git objects (unreferenced
  stash commit dc600eb1), as with every suite restore point.
- 11.12.2's MCP port set back 7782 -> 7787 after Studio Pro exited (port-restore.txt). No Studio Pro left running.
