# Clearing the backlog, second session: running notes (2026-12-23, evening)

Josh's answers (20:50): **one release at the end** (don't move `release` before that); **a hands-off run on all 16 versions**.
No project is updated from here. The other session's note is orchestration-2026-12-23.md (Portal).

**Left alone:** SPB-267, 285, 287, 297 (the Portal session 57be864c, waiting for a typed yes on the trial restore), 295 (needs Josh at
the keyboard), 277 (waits for every project on 3.1.0; they are on 2.43.0), 252 (its rest is on machines not reachable from studio-box-2).
The Portal session plans backups as 3.6.0: whoever releases second takes the next number.

## Waves
1. Builders, each in its own worktree: 294 (vc), 292 (nanoflow convert), 293 (first check), 296 + 274 (guards, upgrade), 278 (hands-off run), 262 (release list).
   At the same time, the no-screen parts of prove-version.mjs on the 12 new versions, from worktree .claude/worktrees/spb-257-version-runs
   (branch spb-257-version-runs, commit a3c72c4a), so each version's failures are known early.
2. Screen parts on the new versions; fixes for what fails (257 to 260), 261 side by side; one agent a group.
3. Hands-off run on all 16; table rows; tested-limits; last re-runs on the merged code; release; close.

## Screen
Only one thing drives windows at a time: `node C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/lane.mjs screen <who> -- <command>`; `quiet` is the version runs' own lane. Log: lane.log beside it.
Titan Time's Studio Pro (pid 7184, 11.12.6) is never touched.

## Log
