# SPB-256 evidence (2026-12-23, studio-box-2)

- `../version-runs/<version>.md`: the results for the four trusted versions, all on commit 71b1acfb.
- `z-*.txt`: what those runs printed. 11.15.0 was killed on purpose during `access` (`-killed`), resumed (`-a`; that time
  Studio Pro's own browser process crashed and it never answered), then resumed to the end (`-resume2`). 11.12.2 is one
  command from start to finish.
- `k1` to `k7`, `broken/`: something disabled on purpose with `--break`, each noticed; and a run killed with two apps
  open, put back by `--restore`.
- `clash/`: why the combine on 11.12.6 sometimes stops short (SPB-294). `run-*` is what the part printed, `windows-*`
  Studio Pro's windows as they changed; `at9` and `at2` are the start value of `mendix.commits-since-gc`.
- The logs name SPB-280 for the nanoflow gap; that ticket became SPB-292 when main was merged.
- `after-review/`: on the final code, after the third review's fixes. `a`: a break used in a part's setup, noticed. `b`: sharing
  and two apps on 11.12.6. `c`: 11.17.0's port setting put on 7999, a run killed while the app was opening, and `--restore`
  putting 7999 back.
