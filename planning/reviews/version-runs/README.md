# Version runs: which file is the latest

The last full round is from 2026-12-25 (suite commit 21747c09, `planning/tools/prove-version.mjs`), on every version from 11.12.2 to 11.18.0.
11.17.1's files are newer: its whole run was made again the same day on 5ca88893 (SPB-262).

| Version | Whole run | Runs again after a fix |
|---|---|---|
| 11.12.2, 11.12.3, 11.12.4, 11.13.0, 11.14.0 | `<version>.md`: one fail, `microflows/clean` | `<version>-recheck.md`: passes. The proof read the saved app before saving it |
| 11.12.5 to 11.12.9, 11.15.0, 11.16.0 | `<version>.md`: no fail | |
| 11.16.1, 11.18.0 | `<version>.md`: the steps without the screen, one fail, `session/paid`, a check of the proof that was out of date | `<version>-screen.md`: that part again and the steps that take the screen, all pass |
| 11.17.1 | `11.17.1.md`: no fail, on a newly made test app (SPB-262) | |
| 11.17.0 | `11.17.0.md`: one fail, `running/red` | `11.17.0-recheck.md`: passes. The suite didn't answer Studio Pro's question about an unsaved document |

Other files (`-together`, `-direct`, `-partial`, older `-screen`) are earlier runs, kept because tickets, `tested-limits.md` and the version table name them. Of 11.17.1's,
only `11.17.1-direct.md` is still named (`tested-limits.md`); it also holds the one Crash Report box in side by side. Its `-partial`, `-screen` and `-together` are named nowhere any more: `11.17.1.md`
answers all they did, and they stay as the record of the earlier tries.

`-hands-off` files are `prove-hands-off.mjs --out-of-date` runs of 2026-12-25 (suite commit cc3e2b96; 11.12.3 and 11.12.4 e3b7265b, which differs in the proof command only;
11.17.1 again on 58499c29): all 16 pass. Where they say the suite's table "has no row for this version", the row was there, with hands-off still unknown
in it; the words are corrected since. For 11.17.1's the row really was out, for SPB-262's trial, though it says only that the table doesn't say yet.

`11.12.2-final` and `11.12.6-final` are whole runs on the released 3.6.0 (a6cee84f, 2026-12-26): 67 pass, 0 fail, 11 not possible on 11.12.2; 70 pass, 0 fail,
8 not possible on 11.12.6. (The runs of 2026-12-25 on eb56670e, with the same counts, are in git history.)
