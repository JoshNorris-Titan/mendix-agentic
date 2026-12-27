---
id: SPB-312
title: A commit that must combine sometimes never starts the rebase on 11.18.0
type: task
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-312 — A commit that must combine sometimes never starts the rebase on 11.18.0

## Context

On 2026-12-26 one of three runs of `clash/combine` on 11.18.0 failed (release code 697fae34, machine busy with the test suite). Studio Pro made the commit, but the rebase onto the server's one newer commit never began. The suite waited its 300 s in `sp-merge.ps1` `Finish-Combine`, with no window showing at the end, then said that the commit is here and not pushed. Nothing was lost. The two runs after it passed in under 90 s each, as did the run of 2026-12-25.

Not known: the cause. In the failed run one Sign In box was declined (this Windows user has no saved sign-in; 3 and 4 in the runs that passed), so a declined box may have ended Studio Pro's own fetch. That would be the proof's doing, not a real project's.

Evidence: `planning/reviews/release-3.6.0-evidence/11.18.0-session-sharing-clash.md`, `11.18.0-clash-again-1.md`, `-2.md`.

If this isn't done, such a commit now and then takes five minutes and has to be finished with a pull and a push.

## Acceptance criteria

- [ ] It is known why the rebase didn't begin, or ten runs in a row on a quiet machine pass
- [ ] When the commit is made and nothing more happens, the suite says so well before five minutes, or finishes it itself with a pull and a push

## Notes
