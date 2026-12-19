SPB-236 evidence: what each file shows (written after review round 1, 2026-12-18)

probe-under-load.txt (+ probe236.test.mjs.txt, runs/endlag/leave.mjs.txt)
  The line-up test's steps recorded six times with capture: playwright, uncut recordings kept, while three other
  full runs were going. Before the sign-in the recorder's lag was 0.04 to 0.10 s (the magenta flash; the green
  flashes agree). After demo-lib's correction at the title card, the steps after it were still 0.28 to 0.52 s off
  ("err"). The black flashes were steady among themselves and the end card matched them, so the picture slipped in
  steps around the page changes (the sign-in, the title card and its leaving), not steadily through the video.
  These probe runs used the code as it was before SPB-236, with no wait.

twin-recorder-vs-screencast.txt (+ twin.mjs.txt)
  Playwright's recorder and the suite's own screencast recording the same page together. The recorder stays a fixed
  offset from the frames' stamps until a navigation, then moves; the screencast stays on the clock. The screencast
  saw frames whose stamps went backwards around the navigation; Playwright 1.61's recorder turns each such step back
  into extra frames (the code is quoted in the file).

round1..3-lineup-with-3-other-runs.txt (+ round.sh.txt)
  Three other runs of every file except screen-demo-live, started 60 s before the line-up test. In each round the
  test WAITED until those runs had finished (about 16 minutes), then recorded on a machine with no other test run
  going. So the rounds show that the wait works and that the test passes once it has waited; they do not show the
  test passing while the load was running. Round 1 ran an earlier version of the code (commit c1e357ff's test, before
  the per-capture result line was added), so it prints no means; rounds 2 and 3 do (0.015 and -0.002 s Playwright).

round4-full-suite-with-2-other-full-runs.txt (+ round4.sh.txt)
  The full suite from the SPB-236 worktree, started together with two other full runs (main, every file). It passed
  (1057 pass, 0 fail, 6 skipped; line-up -0.007 s Playwright). By the time its line-up test ran, the other runs'
  non-live files were done, so it did not need to wait. The two other runs' own line-up tests never ran: their
  screen-demo-live was still queued on the lock when they were stopped after the worktree run ended.

review1-present-docs-and-deadline.txt
  Review round 1: screen-demo-present and screen-demo-docs (21 pass), including the new check that a wait ends by its
  limit: a 2000 ms limit with a 1.5 s listing and a 15 s pause took 2011 ms; a 1000 ms limit with a listing that never
  answers took 1003 ms. Then a live listing on this machine with a 5 s limit (another agent's run was going): it
  returned "load" after 5015 ms. The long load rounds were not run again.
