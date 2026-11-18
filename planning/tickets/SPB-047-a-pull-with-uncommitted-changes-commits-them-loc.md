---
id: SPB-047
title: A pull with uncommitted changes commits them locally first, then pulls
type: story
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: [SPB-046]
requested_by: 
---

# SPB-047 — A pull with uncommitted changes commits them locally first, then pulls

## Context

Josh asked (2026-11-18): when a pull runs and the checkout has local changes, commit them locally (no push) and then do the pull, instead of stopping.

Today a pull with uncommitted changes stops one of two ways:
- `vc.mjs pull` refuses when both sides have commits and the checkout is dirty, and tells Claude to run the whole round (`commit`, which pushes).
- Otherwise Studio Pro itself refuses: a Warning "We were unable to complete the pull because you have uncommitted changes. Please commit first…", which, left open, greys out Pull for every later try (research notes, 2026-11-06).

Either way Josh has to step in. A local commit keeps his work safe in history before the server's work comes in, and nothing reaches the server he didn't ask for.

Depends on SPB-046 because both change `guard-vc.mjs` and the pull step in `vc.mjs` (SPB-046 shipped as 2.16.0).

## Plan

1. **Spike: Studio Pro's commit-only button.** The Commit window's "Commit and Push" has an arrow beside it with no automation id (research notes, SPB-064). Map it on the throwaway (11.12.6) and on an 11.15 proof copy: open the arrow, find the plain "Commit" entry, press it, confirm HEAD moved, the server's branch didn't, and Studio Pro's `mx_metadata` note is on the commit. Also check whether Studio Pro's pull warning counts untracked files (decides which `git status` the pull checks).
2. **`sp-merge.ps1`: `-Step commit -Local`.** Same Commit window path, but presses the commit-only entry. A window offering only "Commit and combine" (server ahead) is fine here: local commit only never needs the server.
3. **`vc.mjs pull`: commit first when dirty.** Before the pull, if the checkout has changes:
   - run the same checks `commit` runs (no agent files among the changes, message held to `outward.forbid`), and settle the `.mpr`;
   - commit locally through step 2 with the auto message (Q1);
   - print it in the announce line ("COMMIT your N changed file(s) LOCALLY, not pushed, then PULL…");
   - then pull. The local commit means both sides may now have commits, so the existing combine path runs.
   - Drop the "pull that would combine refuses uncommitted changes" refusal.
4. **The combine after a local commit**: rebase by default (merge when his message says so), and the result is **never pushed** by the pull (Q2). Rebase complete: press "Finish", not "Push without testing"; the merge bar: plain Commit, not Commit and Push. This also changes today's pull with commits on both sides, which pushes: a pull no longer pushes at all, and a push is its own step (`vc.mjs push`).
5. **Clash:** Studio Pro's abort restores the last local commit, so the auto commit survives. Report: "your changes are committed locally as <sha>, not pushed; the pull clashed on <files>; settle it in Studio Pro." Never commit again.
6. **`guard-vc`:** a pull's pass must always carry a combine choice now (rebase unless "merge"), since a dirty pull turns into one. Tests in `test/guard-vc.test.mjs`.
7. **Release:** minor bump, CHANGELOG ("a pull no longer stops on local changes: they are committed locally first, never pushed by the pull"), update `version-control/SKILL.md` (the refusal rule and the step table), README, research notes; move `release`.

## Decisions (Josh, 2026-11-18)

- **Q1 — The auto commit's message:** the ticket key from the branch, then "local changes saved before pull" (e.g. `TT-834 local changes saved before pull`); no key on the branch → just the plain line. Held to `outward.forbid`.
- **Q2 — Push after combining:** no. The pull never pushes after combining; pushing is a separate step.
- **Q3 — Which pulls:** every `vc.mjs pull` (hands-off runs don't use vc.mjs, so they're unaffected).

## Acceptance criteria

- [ ] Spike: Studio Pro's commit-only entry is driven on 11.12.6 and 11.15; HEAD moves, the server branch doesn't, the commit has its `mx_metadata` note (evidence in Notes)
- [ ] On the throwaway with uncommitted changes and the server behind/level: `vc.mjs pull` commits locally, pulls, and nothing new reaches the server
- [ ] On the throwaway with uncommitted changes and the server ahead: local commit, pull, rebase; nothing new reaches the server (the combined result stays local)
- [ ] An existing pull with commits on both sides and a clean checkout combines without pushing
- [ ] A clash leaves the auto commit in place, nothing pushed, files named, and the message says not to commit again
- [ ] A dirty pull with an agent file among the changes, or a forbidden word in the message, is refused before anything is committed
- [ ] guard-vc tests cover the pull pass always carrying a combine choice; plugin tests pass
- [ ] Released: version bump, CHANGELOG, `version-control/SKILL.md`, README, research notes updated; `release` branch moved

## Notes

**After SPB-046 (mendix-agentic 2.16.0, 2026-11-18) — re-read the plan before Gate 1.**
- Push and pull now need no ask, and a pull with commits on both sides combines and pushes without one. Q2's recommendation ("the pull leaves the result local unless his message also asks to push") goes against that; decide it fresh.
- The pull's pass already always carries a combine choice (rebase, or merge in a version-control message), so plan step 6 is done.
- `vc.mjs pull` now refuses uncommitted changes whenever the server has new work, not only when both sides do (Studio Pro's own warning greys Pull out). Step 3's "drop the refusal" now means that broader one.
- Q3 ("only Josh's asked-for pulls") no longer applies: there are none.

**Gate 1 (2026-11-18):** page `planning/reviews/spb-047-gate-1.html`, waiting on approval. Only a pull where the server has new work commits first (a pull with nothing to bring down commits nothing).
