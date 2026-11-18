---
id: SPB-047
title: A pull with uncommitted changes commits them locally first, then pulls
type: story
status: done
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

- [x] Spike: Studio Pro's commit-only entry is driven on 11.12.6 and 11.15; HEAD moves, the server branch doesn't, the commit has its `mx_metadata` note (evidence in Notes)
- [x] On the throwaway with uncommitted changes and the server level: `vc.mjs pull` commits nothing and pulls nothing (Gate 1: only a pull with something to bring down commits first)
- [x] On the throwaway with uncommitted changes and the server ahead: local commit, pull, rebase; nothing new reaches the server (the combined result stays local)
- [x] An existing pull with commits on both sides and a clean checkout combines without pushing
- [x] A clash leaves the auto commit in place, nothing pushed, files named, and the message says not to commit again
- [x] A dirty pull with an agent file among the changes, or a forbidden word in the message, is refused before anything is committed
- [x] guard-vc tests cover the pull pass always carrying a combine choice; plugin tests pass
- [x] Released: version bump, CHANGELOG, `version-control/SKILL.md`, README, research notes updated; `release` branch moved

## Notes

**After SPB-046 (mendix-agentic 2.16.0, 2026-11-18) — re-read the plan before Gate 1.**
- Push and pull now need no ask, and a pull with commits on both sides combines and pushes without one. Q2's recommendation ("the pull leaves the result local unless his message also asks to push") goes against that; decide it fresh.
- The pull's pass already always carries a combine choice (rebase, or merge in a version-control message), so plan step 6 is done.
- `vc.mjs pull` now refuses uncommitted changes whenever the server has new work, not only when both sides do (Studio Pro's own warning greys Pull out). Step 3's "drop the refusal" now means that broader one.
- Q3 ("only Josh's asked-for pulls") no longer applies: there are none.

**Gate 1 (2026-11-18):** page `planning/reviews/spb-047-gate-1.html`, approved. Q4 (no save-only option on a version, or it can't be pressed reliably): stop and tell Josh, as today, on that version; no command-line commit fallback. Only a pull where the server has new work commits first (a pull with nothing to bring down commits nothing).

**Evidence (2026-11-18).** Files in `planning/reviews/spb-047-evidence/`.
- Spike, 11.12.6 (throwaway, automation mode): the arrow beside Commit and Push / Commit and combine is an unnamed Invoke button whose left edge is the main button's right edge; it opens a menu with MenuItem "Commit locally" (`arrow-11.12.6.txt`, `commit-window-server-ahead-11.12.6.txt`). Commit locally: HEAD cab5f48 → e8747d0, server unchanged, `mx_metadata` note present (`local-commit-11.12.6.txt`); with the server ahead too (`local-commit-server-ahead-11.12.6.txt`, untracked file included). Pull > Rebase > Rebase complete > **Finish**: local 2 ahead / 0 behind, server unchanged, no rebase open, notes kept (`pull-rebase-finish-11.12.6.txt`). Pull > Merge: an Information "The app was updated." comes up with the merge bar and must be closed first; then bar Commit > Commit window ("Merge commit") > Commit locally: merge commit 330a474 local, server unchanged (`pull-merge-local-11.12.6.txt`, `conclude-merge-local-11.12.6.txt`).
- Spike, 11.15.0 (Ameristar proof copy, no automation mode, so no ids): same arrow and "Commit locally" (`am-commit-window-server-ahead-11.15.txt`, `am-2-local-commit-server-ahead-11.15.txt`), Rebase complete > Finish (`am-3-pull-rebase-finish-11.15.txt`), merge bar Commit > Commit locally (`am-5-conclude-merge-local-11.15.txt`); server unchanged each time. Proof-copy setup only: its local bare remote lacked `refs/notes/mx_metadata` (Studio Pro's fetch exit 128), pushed to that bare; the copy has model errors, so 11.15 asks "The project contains errors. Do you still want to commit?" and the spike answered Yes (vc.mjs does not; same as a commit today).
- Live `vc.mjs pull` on the throwaway (pass issued as the guard would, `run-pull.sh`): up to date + 1 changed file → "nothing to pull", nothing committed (`live-1-up-to-date.txt`); server ahead + change, rebase → committed locally 9e79cdf, combined, 4 ahead / 0 behind, server unchanged, note yes (`live-2-rebase.txt`); same with merge → local merge commit 29a0ea3, server unchanged (`live-3-merge.txt`); both sides changed one file → CLASH backed out, the local commit 76d4404 kept and named, nothing pushed (`live-4-clash.txt`); an untracked CLAUDE.md among the changes → refused, HEAD unchanged (`live-5-agent-file.txt`). The forbidden-word refusal is checked in source only (`test/guard-vc.test.mjs`).
- An existing pull with commits on both sides goes through the same `sp-merge.ps1 -Step pull -Combine` path, which now always ends locally (live-2 and live-3 had 5 unpushed commits before the pull).
- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs` → 555 pass, 0 fail.
- Review: fresh no-context subagent on `git diff 60b44b7 -- plugins/`. No high findings. Fixed: guard-vc's pull message still said "pushes the result"; untracked files alone started a commit (now only tracked changes, as before); a branch with no server branch reported "nothing to pull" (now refused); a greyed-out arrow read as "no Commit locally" (now "nothing to commit"); any Information box closed during a combine (now only "was updated", once); a loose ticket-key match (release-2026); stale sp-merge header. Not changed: the ask give-back after a local commit (a pull spends no ask); behaviour tests (every pull path needs Studio Pro open; proven live above). Fixes not re-reviewed or re-run live; tests 555/555 after them.
- Released: mendix-agentic 2.17.0, commit 452e4c5, tag `mendix-agentic--v2.17.0`; `git ls-remote` shows main and release at 452e4c5. CHANGELOG, version-control SKILL.md, README, guard-vc header, research notes updated.
- Left behind on test copies: the throwaway and the Ameristar 11.15 proof copy carry SPB-047 test commits locally and on their local bare remotes (and the Ameristar bare now has `refs/notes/mx_metadata`); both Studio Pros closed.
