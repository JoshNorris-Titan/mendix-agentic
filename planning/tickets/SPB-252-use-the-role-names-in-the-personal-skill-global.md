---
id: SPB-252
title: Use the role names in the personal skill, global instructions and this repo
type: task
status: in-progress
priority: P2
epic: SPB-247
estimate: M
assignee: josh
labels: []
depends_on: [SPB-251]
requested_by: 
---

# SPB-252 — Use the role names in the personal skill, global instructions and this repo

## Context

Josh wants the same names in his non-Mendix repos (2026-12-22). Outside the suite, only Gate 1 exists as a skill, so those repos
get the Project Manager for now. See SPB-247.

## Acceptance criteria

- [x] The personal `gate-1` skill is `project-manager`, its shared core matches the suite's word for word (the suite's test passes), and "gate 1" still starts it.
- [x] In a Mendix workspace the suite's Project Manager is used, not the personal one.
- [x] The global instructions and the personal skills that mention gates (`address-comments`, `autonomous-session`, `github-updates`) use the role names.
- [x] This repo's `CLAUDE.md`, `planning/PLAN.md` and its own skills use the role names.
- [x] This repo's `CLAUDE.md` and the other instructions no longer mention auto-approve.
- [ ] The change is on every machine and account that has the personal skill; list each in Notes.
- [ ] Non-Mendix repos whose instructions mention gates are listed and updated.

## Notes

Checked on studio-box-2's titan account only (2026-12-22): the other machines, the personal and merger accounts, and the
non-Mendix repos haven't been looked at yet. Rename this machine's copy just before SPB-251's full test run, since the suite's test compares the two; the rest follows the release.

## Prep (2026-12-22, read-only)

- **studio-box-2:** one personal copy, `C:\Users\josh52\.claude\skills\gate-1`. No other account folder exists here. The only repo under `C:\Users\Josh\code` is this one, so there is no non-Mendix repo to update on this machine.
- **Not reachable from here:** studio-box-1 refused the sign-in from this box; the laptop and merger-box aren't known to it by the names tried (`desktop`, `merger-box`). Do those from the laptop, or have Josh set up access.
- **Trap:** `gate-1-core.test.mjs` looks for the personal copy only at `skills/gate-1`. After the rename it would find nothing and skip without a word. Point it at `skills/project-manager`, and make a leftover `skills/gate-1` fail.
- **The personal skill has no design step**, so it becomes the Project Manager alone. Acceptance criteria inside the shared core means those repos get them too.
- **Mentions to change:** global `CLAUDE.md` (the code review section, 4 lines), `address-comments` 1, `autonomous-session` 2, `github-updates` 1, this repo's `CLAUDE.md` and `planning/PLAN.md`.

## Progress (2026-12-22)

- studio-box-2's personal skill is now `~/.claude/skills/project-manager`; the suite's core test compares it and passes. Tried in three fresh sessions in a plain repo: "gate 1: …", "project manager: …" and "Start on T-4: …" all started it.
- This repo's `CLAUDE.md` and `PLAN.md` name the Project Manager.
- studio-box-2, titan account: the global `CLAUDE.md` and the `address-comments`, `autonomous-session` and `github-updates` skills use the role names, keeping "(Gate 1)" beside them where another repo still says it.
- In the throwaway, with both skills there, "Start on ROLE-1" started the suite's `mendix-agentic:project-manager`, not the personal one.
- **Left:** studio-box-1, the laptop and merger-box, the personal and merger accounts, and the non-Mendix repos on them. None can be reached from studio-box-2.
