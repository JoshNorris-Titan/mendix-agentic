# Orchestration, 2026-12-17: all open bug tickets

Session on studio-box-2. Josh's answers: SSH to both machines (the laptop works; studio-box-1 refuses this box's keys, so it
gets copy steps instead); Titan Time may be closed normally and reopened if nothing is unsaved, never forced; one suite
release at the end, moving `release`; Talon Scheduler gets its own review port, committed and pushed.

Known before the start: 2.34.2 is the released version. SPB-173 (reel encoder thread count) already fails on main.

## Wave 1

| Agent | Tickets | Where | Studio Pro |
| --- | --- | --- | --- |
| gates | SPB-112, SPB-140, SPB-148 (suite part) | worktree | none |
| reads | SPB-133, SPB-135 | worktree | after the openers lane: read-only on the 11.12.6 throwaway |
| opener | SPB-120, SPB-144 | worktree, plus C:\Users\josh52 on studio-box-2 | second lane: Titan Time and the throwaway, 11.12.6 |
| commits | SPB-150, SPB-190 | worktree, proof copies | first lane: throwaway-b 11.12.6, an 11.12.2 proof copy |
| laptop | SPB-149 | laptop over SSH | none |

One Studio Pro lane at a time: the box has one desktop, and the window scripts need it.

The orchestrator does Talon Scheduler's port setting itself (SPB-148), then the merge, release and close-outs.

## Log

- Talon Scheduler's reviewPort is 8812 (its own commit, pushed). Its laptop forward (18810 / 28810 -> 8810) still points at the old port: see the final report.
