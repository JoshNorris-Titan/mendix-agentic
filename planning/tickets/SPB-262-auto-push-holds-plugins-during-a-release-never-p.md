---
id: SPB-262
title: Auto-push holds plugins/ during a release, never pushes tags, and reads a BOM settings file (twin of studio-agentic SAG-087 and SAG-039)
type: task
status: done
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, auto-push]
depends_on: []
requested_by: 
---

# SPB-262 — Auto-push holds plugins/ during a release, never pushes tags, and reads a BOM settings file (twin of studio-agentic SAG-087 and SAG-039)

## Context

Twin of studio-agentic SAG-168 (C:\Users\Josh\code\JoshNorris-Titan\studio-agentic, planning/tickets/SAG-168-*.md), per studio-agentic's planning/decisions/2026-11-06-shared-package.md ('Until then': a fix to a copied piece files a twin in the other repository). studio-agentic 0.7.0 (SAG-087 and its two review rounds; SAG-039's BOM case) changed its auto-push.mjs: plugins/ is held during a release (.claude/state/release.lock with a 24 h cap and a pid, or a plugin.json version differing between the working tree, HEAD and the upstream), the push names the branch only with --no-follow-tags, a detached HEAD does nothing, status and diffs use --no-renames so a rename into or out of plugins/ is held whole, unpushed commits touching plugins/ are held from the push, and the settings file is read with a UTF-8 or UTF-16 byte-order mark. mendix-agentic's plugins/mendix-agentic/hooks/auto-push.mjs has none of it, and this repository backs itself up with that hook (.claude/settings.json, --enabled), so a release in progress here can be committed as an Auto-update and pushed half done, or a tag pushed early by push.followTags.

## Acceptance criteria

- [x] auto-push.mjs holds plugins/ while .claude/state/release.lock is valid or stale (24 h cap, pid alive, readable started time not in the future), or while a plugins/*/.claude-plugin/plugin.json version differs between the working tree, HEAD and the upstream (origin/HEAD or origin/main with no upstream); a path under plugins/ staged by hand is unstaged, and a staged rename into or out of plugins/ is held whole
- [x] Unpushed commits that touch plugins/ are not pushed while plugins/ is held, and the message names them
- [x] The push names the branch only (refs/heads/<b>:refs/heads/<b>) with --no-follow-tags; a detached HEAD commits and pushes nothing; status and diffs read with --no-renames
- [x] The settings file (.claude/mendix-project.json) is read with a UTF-8 or UTF-16 LE/BE byte-order mark, through the suite's one settings reader
- [x] A release-lock helper (.claude/lib/release-lock.mjs start/end/show) is in this repository and the README's release steps take the lock first and remove it last
- [x] Tests ported from studio-agentic's auto-push-release.test.mjs (SAG-087 and both review rounds) and its SAG-039 BOM case pass here
- [x] Shipped in a mendix-agentic release with a CHANGELOG entry; studio-agentic SAG-168 is told the id and release

## Notes

2026-11-08, implemented on branch twins/2026-11-08 (commit ef55cd7; worktree .claude/worktrees/sag-twins-2026-11-08),
autonomous session under Josh's pre-approval. Merge and release wait for the orchestrator's no-context review, so the
last criterion stays open.

- auto-push.mjs: the release hold, the version-difference hold (working tree / HEAD / upstream, else origin/HEAD or
  origin/main), stale-lock reporting (expired, 24 h cap, dead pid, unreadable, no started time, started in the future),
  hand-staged plugins/ paths unstaged, staged renames into or out of plugins/ held whole, unpushed commits touching
  plugins/ held from the push, `--no-renames` on status and diffs, `symbolic-ref` (detached HEAD: nothing committed or
  pushed), and the push as `--no-follow-tags -u origin refs/heads/<b>:refs/heads/<b>`. Only the SAG-087 parts of
  studio-agentic's auto-push.mjs (at 22d7cc8) were ported: its privacy holds, run folder and subfolder projects are not
  part of this ticket, and neither is the full staged-area secret check (SPB-246, still open). Paths go to git as
  :(literal) pathspecs and `git add` is batched by 100.
- lib/settings.mjs: `decodeText` (UTF-8 BOM, UTF-16 LE/BE BOM), used by `readSettings`, so every hook and script that
  reads `.claude/mendix-project.json` takes a BOM file. Auto-push reads the lock and plugin.json through it too.
- .claude/lib/release-lock.mjs: copied from studio-agentic's (start/end/show; only the header comment differs).
- README "Releasing": take the lock first, remove it last, and what holds plugins/.
- Evidence: `node --test plugins/mendix-agentic/test/auto-push-release.test.mjs` passed 15/15: 12 cases ported from
  studio-agentic's auto-push-release.test.mjs with the hook's messages unchanged, the SAG-039 BOM case widened to UTF-16
  LE/BE, a readSettings BOM unit test, and a release-lock.mjs test (start, refusals, show, end) run on a copy in a
  throwaway folder. Full suite `node --test plugins/mendix-agentic/test/*.test.mjs`: 470 tests, 470 pass.
- This is the second "fix in both" for studio-agentic's planning/decisions/2026-11-06-shared-package.md (fix 1 was
  SPB-246), which is that decision's trigger to reopen studio-agentic SAG-016.

2026-11-08, security review round 1 fixes (no-context reviewer):
- The version check compared against the upstream's tip, so a release fetched but not pulled, or a branch started
  from an older main, read as a local bump and held plugins/ with a false message. It now compares the working tree
  and HEAD against the merge base of HEAD and the upstream (origin/HEAD or origin/main with no upstream).
- A move out of (or into) plugins/ that wasn't staged committed one half: the new copy went up while the deletion was
  held. Deleted paths and new files on opposite sides of plugins/ are now matched by content (HEAD blob vs
  `git hash-object`) and held as a pair. An edited move (different bytes) isn't matched: a known limit.
- Correction to the note above: "every hook and script reads the BOM file" was not true. upgrade.mjs and
  autonomous/scripts/setup.mjs read .claude/mendix-project.json themselves; both now go through decodeText (upgrade
  writes a UTF-16 file back as UTF-8 with a byte-order mark).
- Tests: 4 new cases in auto-push-release.test.mjs (upstream ahead; new branch from older main; an unstaged move out of
  and into plugins/ during a lock). All 4 fail on the previous hook and pass now. Full suite: 478 tests, 476 passed in the full run; the 2 that failed were timing checks under load (phase-exit within-seconds, SPB-253's known flake, and suite-version-review 2.1's pipe-gap timing) and both files pass 34/34 when run alone.

2026-11-08, security review round 2 fixes:
- HIGH: the plugins/ check of unpushed commits used `HEAD --not --remotes`, so a bump already pushed to another branch
  (origin/feat) counted as pushed, and merging that branch into main during a lock or version hold pushed the bump to
  main. It now measures against the push's destination (`HEAD --not origin/<branch>`, else the merge base with
  origin/HEAD or origin/main). Tests A (fast-forward, lock), B (no lock, version hold), C (--no-ff merge, lock) fail on
  the previous hook and pass now; D (no hold) still pushes.
- A file that can't be stat'ed (a dangling link) no longer cancels the move check for the whole turn: it, and the
  deletions on the other side of plugins/, are held; a git failure while matching holds every candidate both sides.
- Known limits (in the hook's header): only plugins/ is held (a top-level .claude-plugin/marketplace.json is not);
  the lock is per checkout; an edited move across plugins/ isn't paired.
- Full suite: 488 tests, 488 pass.

2026-11-08, released: merged as f3a3c56 (twins/2026-11-08, after two no-context security review rounds), bumped in
5b4e855 "Release mendix-agentic 1.26.0 and mendix-starter 1.4.2" with CHANGELOG entries; tags mendix-agentic--v1.26.0 and
mendix-starter--v1.4.2; `release` moved to 5b4e855; full suite on main 488/488. The release took the new release lock
(.claude/state/release.lock) before the merge and removed it after the tags were pushed. `git ls-remote origin`:
main, release, and both tags (peeled) at 5b4e855b8cb3d03c7e55f586fbd759daefc561f9. studio-agentic SAG-168 is told the id and
release through this session's report to the orchestrator (this session may not edit studio-agentic).
Follow-up filed: SPB-263 (take 1.26.0 on every project).
