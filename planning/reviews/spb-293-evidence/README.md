# SPB-293 evidence (2026-12-23 and 24, studio-box-2)

- `raw-<version>.txt`, `signals-raw.txt`: what Studio Pro itself answered, by the second, after 12 fresh opens with a microflow broken at once.
- `before-check-1-rule/`: the suite on commit eb775a4f. 11.15.0 open 2 shows the hole that was left (the hook cleared a broken microflow); 11.17.0 open 3's FAIL is the script's own (Studio Pro moved to a new number, so "not stale" was right).
- `first-check-<version>.txt`: the final code (201f2166), six opens each, all as it should be. Made with `planning/tools/prove-first-check.mjs`.
