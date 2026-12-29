# SPB-294 evidence (studio-box-2, Studio Pro 11.12.6's test app, 2026-12-23 and 24)

`run-*` is what `prove-version.mjs 11.12.6 --parts clash` printed, `*.md` its result, `windows-*` Studio Pro's windows as they changed.

- `a2-at9 a3-at9 a4-at9`, `b1-at2 b2-at2 b3-at2`: the six runs asked for, on 9b7fab07, `mendix.commits-since-gc` at 9 and at 2. All pass.
- `a3-at9` met two of the cases: Rebase complete closed without pushing (00:15:59), Studio Pro's Push pressed at 00:16:08, pushed by 00:16:15;
  and the unsaved-changes question, answered Cancel, named, saved and run again.
- `a1-at9` (d2776803): the question once, passed.
- `old-lock` (before the fix) and `lock1` (after): `.git/index.lock` held on purpose (`lock.mjs`) so Studio Pro's first abort fails.
  Before: the rebase stays open, clash/clash fails. After: Abort Rebase pressed again, backed out, pass.
- "Updating the app has failed" didn't come up in these runs; it is tested on its recorded words (`test/combine-short.test.mjs`).
- `c1-at9` (2e69d1f8, after the review's fixes; counter at 9): both pass. Rebase complete closed without pushing (02:54:52), Push pressed at 02:55:02, pushed by 02:55:07. A late push, a push with no box, a newer push on top, a silent server
  and the question during the combine or a push are tested on stand-in windows and a real git repository only (`test/combine-short.test.mjs`).
- `d1-at9 d3-at9 d5-at9`, `d2-at2 d4-at2 d6-at2`: the final code (d51c082a, after the second review), counter at 9 and at 2. All pass, first
  run of each. Rebase complete stayed open until its push ended in five; `d4-at2` shows only the Push changes window (17 s without a look), so
  which push it was can't be told. In `d1-at9` the first try's menu didn't open and the prover's retry passed.
- `review2-probe.txt`: the second reviewer's states on real repositories, after the fixes. Studio Pro is a stand-in there, so its windows "couldn't
  be looked at" and the cases that landed exit 1 for that alone; with a stand-in for the look too they are in `test/combine-short.test.mjs`.
- `e1-at9`, `e2-at2`, `e4-at9`, `e5-at2`, `e3-sharing-11.17.0`: cb5be167, after the third review. `e3-sharing`: all 5 pass, first run. The clash runs:
  - `e1-at9`: combine FAILED, clash passed. The first commit found Commit greyed out; at the prover's second try Studio Pro asked to save
    the microflow the prover had just saved (cause not found). The suite cancelled, committed nothing and gave the save command.
  - `e2-at2`: combine passed (Studio Pro's own Push was used after Rebase complete closed, counter at 2). Clash FAILED: Studio Pro said "The commit has
    been made, but updating the app has failed". The suite said the commit is here, not combined, pull then push.
  - `e4-at9`, `e5-at2`: the same two again, nothing changed: both checks pass in each. e1 and e2 ran while the whole plugin suite ran too.
- `review3-probe.txt`: the third reviewer's cases on the fixed code (Studio Pro is a stand-in). All commits, pushes and pulls exit 0; `slow-branch` refuses.
