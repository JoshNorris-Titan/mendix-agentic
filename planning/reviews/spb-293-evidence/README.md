# SPB-293 evidence (2026-12-23 and 24, studio-box-2)

After the review (a clean answer is compared with `mx check` until the checker keeps up). Made with `planning/tools/prove-first-check.mjs <version> <opens>`:

- `first-check-11.15.0.txt` (556d460f): 6 opens, 2 with the change sent before the checker's first run.
- `first-check-11.17.0.txt` (556d460f) and `-more.txt` (5409db41): 10 and 8 opens. The change was seen to be sent before the first run in only 1 of 18.
- `first-check-11.12.6.txt` (5409db41): 3 opens. `-old-rule.txt` (556d460f): the run that showed 11.12.6 answers clean too early as well.
- `first-check-11.12.2.txt` (e4af93de): 2 opens. `11.12.2-before-greyed-save/`: 8 not as they should be; the app was on disk, but a save was still asked for.
- `prove-version-errors-11.15.0.md`: prove-version's errors part.
- `plugin-tests.txt`: every plugin test file by itself, on 556d460f: 1640 pass, 2 fail (one of main's own, one timing).
- `mx-check-json-11.15.0.json`: what `mx check -j` writes.

Before the review:

- `raw-<version>.txt`, `signals-raw.txt`: what Studio Pro itself answered, by the second, after 12 fresh opens.
- `before-check-1-rule/` (eb775a4f), `before-mx-check/` (201f2166): earlier rules.
