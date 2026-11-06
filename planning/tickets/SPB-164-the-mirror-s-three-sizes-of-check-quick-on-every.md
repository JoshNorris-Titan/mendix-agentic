---
id: SPB-164
title: "The mirror's three sizes of check: quick on every change, background at approval, nightly"
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-104]
requested_by: 
---

# SPB-164 — The mirror's three sizes of check: quick on every change, background at approval, nightly

## Context

Split from SPB-104 at its Gate 1 (approved 2026-11-04): m2 on reviews/spb-098-sort.html. Titan Time and WebCoQuote each carry ui/scripts/verify.mjs (494 / 501 lines, differ) with check / gate / nightly paths and the test tiers those paths run (S0-S9, P0-P7); the suite engine has none of them. The tiers must be sorted into engine tests (suite) and project tests (stay). Decided at SPB-104's Gate 1: the nightly run starts as a scheduled job on this machine, off until a project turns it on in its settings (a cloud schedule cannot reach the machine).

## Acceptance criteria

- [x] A quick check runs on every mirror change (types, the stylesheet pipeline, flows, the fast unit tests, the touched pages against their reference pictures) and must be green
- [x] A fuller check starts in the background when Josh approves the mirror, and Gate 6 reads its result
- [x] A nightly run exists, started by a scheduled job on this machine that a project turns on in its settings (off by default)
- [x] The projects' test tiers are sorted into engine tests (shipped by the suite) and project tests (left with the project), on a page Josh approves
- [x] Shown working on a proof copy with a mirror, with the evidence in Notes

## Notes

**Gate 1 (2026-11-05):** `reviews/spb-164-gate-1.html`. Inventory of both projects' tiers (fresh agent, read-only): selection is by `--project` plus folder lists in each project's `test:check` / `test:gate` / `test:nightly` / `test:nightly-browser` scripts; `vitest.config.ts` is the template's in both; the template ships no `verify.mjs`, none of those scripts, and no `src/pages/index.ts` (imported by several tests). Roughly 70 files are name-swapped twins (ENGINE), about 40 MIXED, the rest PROJECT (mostly Titan Time's P1 ticket tests, S9 pilots). Proposed: ENGINE tests ship and pick their pages from the running app; MIXED stay with the project, split ticketed. Questions: the mixed tests, a red background check at Gate 6, where the nightly result reaches Josh, proof copies. Waiting for approval.

**Gate 1 approved 2026-11-05**, all recommendations: mixed tests stay with their projects (split ticketed); a red background check means Gate 6 names it and the work is not proven until clean; nightly writes a report and the next session in that project mentions a red one; proofs on the `spb-126-proof` copies.

Filed SPB-172 (split the mixed tests). Sort page: `reviews/spb-164-test-sort.html`, waiting for Josh's approval before anything moves.

**Sort approved 2026-11-05** (`reviews/spb-164-test-sort.html`, "approved as shown").

**Built (suite 1.17.0, 2026-11-05).** `mirror/template/scripts/verify.mjs` (merged from both projects' copies: paths check / gate / nightly / verify, three outcomes, size lists `test/suite/sizes.json` + `test/sizes.json`, result file `out/verify/<path>.json` with a fingerprint, `--status`, NOT RUN counted apart, a no-reference-set mirror PENDING); `mirror/nightly.mjs` (Windows scheduled job per mirror folder, made to match `mirror.nightly` at session start, red / dead / overdue / never-run lines); settings `mirror.verifyThrough`, `mirror.nightly`, `mirror.nightlyTime`; `vitest.config.ts` browser groups; `machinery.json` `superseded` (73 project tests) with upgrade listing and delete-only-when-named; 78 suite test files under `test/suite/` moved by six agents, each picking from the app and NOT RUN when it can't (`support/not-here.ts`); gates 3, 4, 6; README, mirror CLAUDE.md, CHANGELOG, research notes. Filed SPB-172 (split the mixed tests), SPB-173 (unstyled classes found per project), SPB-174 (11.15 engine gaps), SPB-175 (template housekeeping), SPB-176 (projects' own tests already failing on the copies).

**Evidence (2026-11-05)**, in `reviews/spb-164-evidence/`:
- Suite tests 286/286 (`suite-tests.txt`); the runner's own Vitest tests 26/26 on Brookfield; typecheck and lint clean in all four copies.
- Quick check (`*-check.txt`): Ameristar PENDING, 0 fail, 937 passed / 100 NOT RUN, 43 s. Titan Time and WebCoQuote: every suite step green; `tests:quick` red only on their own already-failing tests (40 / 27, identical on the 1.16.0 engine files: `*-project-failures-on-1.16.0.txt`, SPB-176). Brookfield (never built): the older `test/S2` goldens and `flows:check` can't run without a build (SPB-175).
- Caught a broken change: Titan Time's Reports title changed, `npm run check -- Main.Reports` FAIL "1 page DIFFERS" (1,080 px); restored, SAME (`tt-check-broken.txt`, `tt-check-restored.txt`).
- Background check on Ameristar: `--status` RUNNING mid-run, then PENDING (6 pass, 3 pending, 0 fail); STALE after a mirror file changed (`am-gate*.txt`).
- Nightly on Ameristar, run exactly as the job runs it: FAIL only on Ameristar's own `test/poc/poc.test.ts`, which no check ran before (SPB-176); the session-start line names it RED (`am-nightly*.txt`). Creating a real Windows scheduled task was refused by this session's permission check (unapproved persistence), so the job itself is proven with a faked schtasks only (`test/nightly.test.mjs`): open on the evidence page.
- Proof copies prepared: superseded tests removed by the upgrade, support files deleted, `test/sizes.json` written at the old sizes, the projects' unstyled classes allow-listed pointing at SPB-173, widget definitions regenerated, WebCoQuote's reference set rewritten.
- Three fresh-context reviews (high, medium, medium): 13 + 9 + 9 findings, 30 taken, 1 noted (`reviews.txt`).

Evidence page: `reviews/spb-164-evidence.html`, waiting for Josh (open question: create a real scheduled job on the Ameristar copy to prove it, then delete it).

**Josh's answers (2026-11-05, evidence page):** yes, create a real nightly job on the Ameristar copy, run it once, then delete it; approved, close once that is done.

**Real scheduled job (2026-11-05, `reviews/spb-164-evidence/real-nightly-*.txt`).** Turned `mirror.nightly` on in the Ameristar copy: the job was created and reads back from Windows with its time and launcher. Its first run sat "Queued": schtasks' `/SC DAILY` leaves Windows' defaults, which never start a task on battery (the laptop was at 64%, discharging). Fixed in 1.17.0: the suite writes the whole task definition (`/XML`: runs on battery, a missed night runs on waking, one at a time; a task with the defaults is made again). Re-synced ("updated"), run through Task Scheduler: started 18:06:30, `nightly.json` finished 18:07:50 with the same verdict as the hand run (red only on Ameristar's own poc test, SPB-176); the real session-start hook printed the RED line. Switched off: the next session start removed the job ("was removed"), `schtasks /Query` finds no such task, no launcher, record or definition left; the copy's settings restored byte for byte. Review 4 (fresh, medium) on the change: 5 findings, all taken (`reviews.txt`). Suite tests 288/288.

**Approved and closed 2026-11-05** (Josh, evidence page: real nightly job yes, close once done; done). Close-out: SPB-176 cancelled as a duplicate of SPB-141, SPB-152, SPB-160 (its evidence added to each); SPB-156 noted; filed SPB-177 (take 1.17.0 on the four real mirrors).
