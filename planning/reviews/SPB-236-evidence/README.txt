SPB-236 evidence: what each file shows (written after review round 1, 2026-12-18)

probe-under-load.txt (+ probe236.test.mjs.txt, runs/endlag/leave.mjs.txt)
  The line-up test's steps recorded six times with capture: playwright, uncut recordings kept, while three other
  full runs were going. Before the sign-in the recorder's lag was 0.04 to 0.10 s at the magenta flash (flashLag
  0.076, 0.101, 0.082, 0.084, 0.067, 0.038). The green flashes, from the per-flash section: run 1 0.016/0.076/0.068,
  run 2 0.020/0.091/0.086, run 3 0.015/0.157/0.106, run 4 -0.563/-0.541/none, run 5 0.008/0.046/0.103, run 6
  -0.608/-0.586/none; runs 3, 4 and 6 differ from the magenta flash (in 4 and 6 the search found something else or
  nothing), so they are not used as support. After demo-lib's correction at the title card, the steps after it were
  still 0.28 to 0.52 s off. The black flashes were steady among themselves and the end card matched them, so the
  picture slipped in steps around the page changes (the sign-in, the title card and its leaving), not steadily
  through the video.
  TWO "err" SERIES: the raw "PROBE {...}" lines carry an "err" the probe computed itself, with a search window that
  caught the wrong flash (values -0.14 to -0.44: wrong, kept only as the raw record). The "per flash (runs.mjs)"
  section recomputes it from the kept recordings, matching each flash in order: those (0.283 to 0.517) are the ones
  quoted everywhere.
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
  test passing while the load was running. Rounds 1 to 3 ran uncommitted working-tree code, before commit c1e357ff;
  round 1 an earlier version still (no per-capture result line, so it prints no means); rounds 2 and 3 print them
  (0.015 and -0.002 s Playwright).

round4-full-suite-with-2-other-full-runs.txt (+ round4.sh.txt)
  The full suite from the SPB-236 worktree (commit c1e357ff), started together with two other full runs (main, every
  file). It passed (1057 pass, 0 fail, 6 skipped; line-up -0.007 s Playwright). By the time its line-up test ran, the
  other runs' non-live files were done, so it did not need to wait. The two other runs' own line-up tests never ran:
  their screen-demo-live was still queued on the lock when they were stopped after the worktree run ended.

ALL OF ROUNDS 1 TO 4 RAN CODE FROM BEFORE REVIEW 1: a 20-minute first wait, a synchronous 60 s process listing and a
pause that wasn't bounded by the deadline. The current code (reviews 1 and 2: a 45-minute first wait, an asynchronous
listing of at most 60 s, waits that end by their limit, failed listings retried, dead runners' files not counted,
the under-load label per recording) is proven only by unit tests and short live listings
(review1-present-docs-and-deadline.txt, review2-present-docs-and-listing.txt), not by another load round.

review1-present-docs-and-deadline.txt
  Review round 1: screen-demo-present and screen-demo-docs (21 pass), including the new check that a wait ends by its
  limit: a 2000 ms limit with a 1.5 s listing and a 15 s pause took 2011 ms; a 1000 ms limit with a listing that never
  answers took 1003 ms. Then a live listing on this machine with a 5 s limit (another agent's run was going): it
  returned "load" after 5015 ms. The long load rounds were not run again.

review2-present-docs-and-listing.txt
  Review round 2: screen-demo-present and screen-demo-docs (22 pass), including: a wait ends by its limit (2005 ms
  for a 2000 ms limit with a 1.5 s listing), a listing never answering ends as "unknown" (1007 ms for 1000 ms), a
  failed or throwing listing is tried again and the last good listing decides, three failures with none good end it
  at once; a file whose runner has died is not counted; and a real listing (680 ms) during which a 100 ms timer
  fired 6 times. For contrast, the same timer around the old synchronous listing (647 ms) fired 0 times during it.
