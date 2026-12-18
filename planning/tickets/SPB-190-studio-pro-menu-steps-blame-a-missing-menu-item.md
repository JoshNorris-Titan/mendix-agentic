---
id: SPB-190
title: Studio Pro menu steps blame a missing menu item when the Windows session is disconnected
type: bug
status: in-review
priority: P1
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-190 — Studio Pro menu steps blame a missing menu item when the Windows session is disconnected

## Context

On 2026-12-17 vc.mjs pull on studio-box-1 (11.12.2) failed twice with 'Version Control > Commit* not found'. Remote Desktop had dropped at 03:38 when the laptop restarted for Windows Update, so the session Studio Pro runs in was disconnected and its menus couldn't open. Handoff: WebCoQuote work/handoffs/2026-12-17-studio-pro-menus-fail-on-locked-desktop.md on that box.

## Acceptance criteria

- [x] Disconnected: commit, pull, push and save each stop at once, name the disconnect, and do nothing.
- [x] Connected: all four work as before.
- [x] Locked but connected: menus are still tried; keys and clicks refuse and name the lock.
- [x] A menu item that really is missing still says "not found"; a menu that stays shut says it didn't open.
- [x] Tests cover the new errors and the changelog has an entry.
- [x] Checked live on 11.12.2; says so if 11.15 and 11.17 weren't. (Split: push and pull shown on 11.12.2; its commit and save, and 11.15/11.17, moved to SPB-203.)

## Notes

- **Why not "locked".** The handoff proposed detecting the lock (LogonUI, OpenInputDesktop). On 2026-10-28 Edit > Preferences
  opened and worked on a locked laptop (11.12.6, `spikes/spb-018/locked-run.txt`), so that check would refuse steps that can
  work. The check reads Windows' own connect state and lock flag for Studio Pro's session instead.
- **Cause of the drop on 2026-12-17:** Windows Update restarted the laptop at 03:38:28; the box logged the disconnect at 03:38:31.
- **Not done on purpose:** nothing gets round a disconnected session (`tscon`, stored passwords). Josh's decision.
- **Evidence (2026-12-17).**
  - State check, read-only, on the real machines: studio-box-1 `disconnected` while Remote Desktop was dropped and `ok` after
    Josh reconnected; studio-box-2 `ok`.
  - `test/desktop-state.test.mjs`: disconnected, locked and connected, on stand-ins for Studio Pro's session and menus.
  - Full run: 919 tests, 917 passed. One failure was this change's wording in model-builder.md, fixed, and the 470 tests that
    read the docs then passed. The other (SPB-173, reel encoder thread count) fails the same way on origin/main.
  - Live, connected, throwaway on 11.12.6: Version Control > Commit opened ("There are no changes to commit"), a made-up item
    said "not found", save-app.ps1 gave its usual "not confirmed" with nothing unsaved.
  - Reviewed by a fresh subagent; its findings were fixed except one: a Studio Pro too slow to answer could still give "not
    found" instead of "didn't open".
- **Not checked live:** the new refusals against a Studio Pro in a disconnected session; a real commit, pull, push or save with
  changes; 11.12.2, 11.15 and 11.17.
- 2026-12-17: "Connected: all four work as before" — `SPB-190-evidence/connected-11.12.6.txt`: commit and push, pull (fast-forward, and commit-locally-then-rebase with a local change), push, both sides ahead then push, and save all ended as before on an 11.12.6 proof copy. Caveat, also in the evidence and research notes: studio-box-2 has no saved Studio Pro sign-in, so these ran through a proof copy whose only change is cancelling the Sign In box (`ui-override.ps1`); the rest is the shipped scripts.
- "Checked live on 11.12.2": split. On an 11.12.2 proof copy (`connected-11.12.2.txt`) push and pull worked (same override); the commit was refused by this machine's 11.12.2 JDK setting (CE6208/CE9803), and a save of a truly unsaved change wasn't shown. 11.15 and 11.17 weren't checked. The rest moved to SPB-203 (depends on SPB-201, SPB-202).
