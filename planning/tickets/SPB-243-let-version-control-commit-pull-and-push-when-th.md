---
id: SPB-243
title: Let version-control commit, pull and push when the server has moved on
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, git, webcoquote]
depends_on: []
requested_by: 
---



# SPB-243 — Let version-control commit, pull and push when the server has moved on

## Context

Josh, 2026-11-06, in a WebCoQuote session: "go ahead and commit my current changes, pull in the ones I'm behind on
and push it all". The branch had one uncommitted change locally and two of Mike's commits on the Team Server. Suite
1.21.0's `version-control` (SPB-240) refused: `vc.mjs commit` refuses while the server is ahead, `vc.mjs pull` refuses
when both sides have commits, and `sp-merge.ps1`'s pull cancels Studio Pro's Rebase/Merge window. All three were
deliberate in SPB-240 ("combining is Josh's call"). Josh asked: "can you add to the version control functionality so
this works?" Without it, every time a teammate pushes first, Josh has to do the whole round in Studio Pro himself.

## Acceptance criteria

- [x] Gate 1 approved (`planning/reviews/spb-243-gate-1.html`)
- [x] When Josh asks to commit, pull and push and the server has moved on, the suite combines his work with the server's the way the Gate 1 answers say, and ends with the branch level with the server
- [x] The combine choice (rebase or merge) is named in the Yes/No box before anything happens
- [x] A conflict is handled the way the Gate 1 answers say, and leaves the checkout as described
- [x] guard-vc still refuses anything Josh's latest message doesn't ask for; destructive git stays refused
- [x] Proven on a proof copy of the throwaway app with commits on both sides: no conflict, and a conflict
- [x] Suite release (version, CHANGELOG, SKILL.md, README/core.md where they describe it); plugin tests pass
- [x] Fresh-context review run and its findings dealt with
- [x] Josh approves the evidence page

## Notes

**Gate 1 approved by Josh, 2026-11-06 ("approved", recommendations as preselected):** rebase by default, merge only
when his message says "merge"; on a clash, back out and leave the checkout exactly as before, saying what clashed; one
Yes/No box naming the whole round (commit, pull, how combined, push).

**Built and proven, 2026-11-06.** Spike on the proof copy (`C:\Users\Josh\Mendix\spb-240-proof`, branch
`spb-243-proof` on the throwaway's remote, a sparse clone in the session scratchpad as the teammate) mapped Studio Pro's
combine windows; recorded in `research-notes.md`. Then through the real guard (typed-message transcript) and `vc.mjs`,
the Yes/No box pressed by a proof helper (scenario A's box was answered by Josh himself: the helper's press failed and
was fixed). Evidence in `planning/reviews/spb-243-evidence/`:
- A `proof-a-commit-rebase.txt`: Josh's own words, server 1 ahead, uncommitted file: committed, rebased, pushed, level, note yes.
- G1/B `proof-b-clash-rebase.txt`: "commit and push" while behind is refused; "commit, pull and push" with a clash is backed out (no rebase open, files as before, nothing pushed, local commit kept and named).
- G2/D `proof-d-clash-merge.txt`: "pull the latest" with both sides is refused; "pull, merge it and push" with a clash is backed out. (`-first-try.txt`: the merge bar lookup missed; fixed.)
- C `proof-c-pull-merge.txt`, E `proof-e-commit-merge.txt`, F `proof-f-pull-rebase.txt`: merge pull, commit + merge, rebase pull, each pushed and level with the note.
- H `proof-h-unchanged.txt`: plain commit and plain pull (updated, then up to date). (`-first-try.txt`: a plain pull failed after 180 s with no Information box although it had pulled, as in SPB-240's proof-pull; fixed by reading the branch.)
- Plugin tests: 394 pass, 0 fail (`suite-tests.txt`).
**Not as Gate 1 said:** "leave everything as it was before" holds for the files and the server, but a commit the step
made before the clash stays as a local commit (Studio Pro's Abort restores to the last local commit). Undoing it would
need a git reset in the checkout; left as is and said in the refusal.

**First fresh review (2026-11-06), 8 findings, all dealt with:** "don't merge" / "merge-dialog" picked merge (now the
word on its own, not after a negation); a pull's round counted "commit" (now only push, as documented); a merge clash
shown as the "Detected conflicts while merging" window wasn't handled (added); "Nothing was committed" after a rebase
rewrote history (now any HEAD move counts as committed); pull ignored a failed fetch (now refused); the plain-pull
fallback could finish early (10 s settle); a missing button gave a non-FAILED error (handled); a refused flag left the
pass unspent (now spent first). Re-proof (`proof-r-after-review.txt`, `proof-r-first-try-note.txt`) found two more,
both fixed and proven in `proof-s-after-empty-fix.txt`: a both-sides-added clash comes as an Error box first (now
backed out like any clash), and a rebase that drops an already-pushed commit as empty has nothing to push (now ends
"nothing left to push"). Tests 394/394.

**Second fresh review (2026-11-06), 9 findings:** fixed: "merge rather than rebase" / "no rebase, merge it" gave rebase
(now a word counts only when not turned down in its clause; my own test had asserted the wrong answer); the Error box
closed by name only (now by inner text too); a back-out failing part way gave the wrong next step (now "a rebase/merge
is STILL OPEN … do nothing else"); a combining pull with uncommitted changes (now refused: ask for the whole round);
git stderr under PowerShell 5.1's Stop (now a read-only helper that swallows it); the header comment. Not changed:
a race where the server moves between merge and its commit (covered by the STILL OPEN message), the slow Information
box after 10 s (low), and "pull and push" with only local commits (a guess about Studio Pro not seen in the proof).
Re-proof `proof-t-after-second-review.txt`: uncommitted refusal, rebase clash and merge clash backed out (nothing
left open), rebase pull with nothing left to push, commit + merge round, plain pull. Tests 394/394. Suite 1.22.0:
version, CHANGELOG, SKILL.md, README. Moved to in-review for Josh's approval of `planning/reviews/spb-243-evidence.html`.

**Approved by Josh, 2026-11-06:** "approved, go with recs": a clash keeps the saved change as a local commit (fine as
is); mark done and put 1.22.0 on every project (SPB-244).
