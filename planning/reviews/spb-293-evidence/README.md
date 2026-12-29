# SPB-293 evidence (2026-12-23 and 24, studio-box-2)

Final code (5cc82652), after the second review. Made with `planning/tools/prove-first-check.mjs <version> 2`: two fresh opens, the second kept open past 5 minutes, then changes checked at once.

- `first-check-11.12.6.txt`, `-11.12.2.txt`, `-11.15.0.txt`, `-11.17.0.txt`: all as they should be, each test app put back.
- `plugin-tests.txt`: every plugin and planning/tools test file by itself on dacda0b8 (no plugin file changed since): 1862 pass, 1 fail (`convert-ui-search`, passes alone, 25 of 25), 7 skipped.
- `reviewer-probes/`: the second reviewer's probes, run on 289e6f80.
- `mx-check-json-11.15.0.json`: what `mx check -j` writes.

Earlier:

- `not-put-back/`: the same four runs on dacda0b8. The script didn't wait for the test app to be put back between opens, so they don't count.
- `after-review-1/`: the first review's fixes (556d460f to 81dab951): 11.15.0 6 opens, 11.17.0 18, 11.12.6 3, 11.12.2 2, and prove-version's errors part on 11.15.0.
- `raw-<version>.txt`, `signals-raw.txt`: what Studio Pro itself answered, by the second, after 12 fresh opens.
- `before-check-1-rule/` (eb775a4f), `before-mx-check/` (201f2166): earlier rules.
