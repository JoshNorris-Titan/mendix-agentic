# SPB-294 evidence (studio-box-2, Studio Pro 11.12.6's test app, 2026-12-23 and 24)

`run-*` is what `prove-version.mjs 11.12.6 --parts clash` printed, `*.md` its result, `windows-*` Studio Pro's windows as they changed.

- `a2-at9 a3-at9 a4-at9`, `b1-at2 b2-at2 b3-at2`: the six runs asked for, on 9b7fab07, `mendix.commits-since-gc` at 9 and at 2. All pass.
- `a3-at9` met two of the cases: Rebase complete closed without pushing (00:15:59), Studio Pro's Push pressed at 00:16:08, pushed by 00:16:15;
  and the unsaved-changes question, answered Cancel, named, saved and run again.
- `a1-at9` (d2776803): the question once, passed.
- `old-lock` (before the fix) and `lock1` (after): `.git/index.lock` held on purpose (`lock.mjs`) so Studio Pro's first abort fails.
  Before: the rebase stays open, clash/clash fails. After: Abort Rebase pressed again, backed out, pass.
- "Updating the app has failed" didn't come up in these runs; it is tested on its recorded words (`test/combine-short.test.mjs`).
