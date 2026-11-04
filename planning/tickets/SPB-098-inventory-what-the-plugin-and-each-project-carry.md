---
id: SPB-098
title: Inventory what the plugin and each project carry, and sort every piece
type: spike
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-098 — Inventory what the plugin and each project carry, and sort every piece

## Context

Before splitting, know what exists. The suite is spread over the mendix-starter plugin, the
personal skills folder (copies of the layout, nanoflow and microflow-format skills, and the per-project
"open Studio Pro" launchers), and each project's own Claude setup (Titan Time and WebCoQuote carry
their own agents, commands, hooks, checks and tools). Some of what a project carries may be a general
tool that belongs in the suite; some of the plugin is starter opinion that an existing project must be
able to leave out. This inventory decides both. Read-only: nothing is moved or changed.

## Acceptance criteria

- [x] Every skill, agent, hook, command, check and tool in the plugin, the personal skills folder and the four projects is listed with where it lives
- [x] Each is sorted as suite, starter, project rule, or drop, with a one-line reason
- [x] Duplicates and near-duplicates are paired up, saying which copy is newest
- [x] Every opinion in the suite that a project must be able to change or switch off is listed (these become project settings)
- [x] The result is on a local page for Josh, and he has approved the sorting

## Notes
Gate 1 approved 2026-11-03: the four projects only (Demo App left out); where this plan lives is
decided in SPB-099.

**Evidence (2026-11-03).** The sort is on `reviews/spb-098-sort.html` (59 rows, each with group
and reason). How it was gathered, all read-only:

- Listing: `ls` of the plugin's `skills/ agents/ hooks/ rules/ workflows/`, `~/.claude/skills`,
  and each project's `.claude` (Titan Time's resolved through its junctions to `main/.claude`);
  descriptions from each `SKILL.md`, agent and command front matter, hook header comments,
  and each project's `settings.json` hooks and `enabledPlugins`.
- Duplicates: `diff -rq` and newest file date per copy. Personal vs plugin: layouts 0 diffs;
  nanoflows 2 (plugin newer); microflow-format 4 (personal newer, 10-28 vs 10-23). Titan Time vs
  plugin: check-logs 3 (plugin newer), deployment-summary 7, pre-commit-check 2, screen-demo 4
  (Titan Time newer on all three, 11-02). WebCoQuote vs plugin: pre-commit-check 2, screen-demo 7.
  Titan Time vs WebCoQuote: 28 of 30 lint rules and 4 of 8 commands byte-identical (`cmp`).
- Mirror machinery vs the starter template (`diff -rq` of `scripts/` and `translator/`):
  Brookfield 0+0, Ameristar 3+0, Titan Time 14+14, WebCoQuote 11+24 differing files.
- Starter-written instructions: Brookfield vs Ameristar `CLAUDE.md` (190/191 lines) differ in 21 lines.
- Settings the suite must expose: the 13 listed on the page, from the starter's built-in habits
  and the fields `mendix-project.json` and `autonomous/scripts/config.mjs` already read.
- Outside the sort: `~/.claude/skills/ai-studio-*` are junctions to
  `Desktop/ai-studio-skills`, which no longer exists (moved to `code/_local/ai-studio-skills`).

**Workflow additions (2026-11-03, added at Josh's request).** Two read-only agents compared Titan
Time's and WebCoQuote's own rules, skills, agents and tools with the plugin's gates; I read the
Brookfield and Ameristar instructions against the starter's template (`diff`: project facts only)
and Brookfield's `docs/tickets.md`. Spot-checked against the files: WebCoQuote
`model-code-review/SKILL.md` 116, `CLAUDE.md` 245, `ui/CLAUDE.md` 49; Titan Time `main/CLAUDE.md`
408 and 419, `main/tools/`, `ui/baselines/`. 36 additions are on the sort page, each with a
port / later / leave choice, plus question 5 on the gate shape (both projects run six gates with
no written plan). The sweep also found Titan Time's `main/tools/` page-safety checks, which the
first listing missed; they are now rows in the sort.

**Josh's answers (2026-11-03, pasted from the page's Copy answers).**
1. The sort: approved as is.
2. Gate 1: **the suite carries its own Gate 1** (not my recommendation, which was to leave it personal).
3. Add-ons (email, SSO, token links): starter.
4. The lint and shortcut-command toolkit: suite, as an optional piece a project turns on.
5. Gate shape: keep the suite's seven gates; a project can name or skip steps in its settings.

Workflow additions:
- **Port (27):** r1–r7, p1–p3, m1–m6, s1, s3, s4, t1–t4, w1–w3.
  m6 (mirror demo videos at the mirror hand-off) is port, not my recommended later.
- **Later (8):** p4–p6, m7, s2, t6, t7, w5.
- **Leave with the project (2):** t5 (WebCoQuote's separate approval for data, security and
  navigation changes) and w4 (Titan Time's one workspace spanning several repos).

The ids are the ones on `reviews/spb-098-sort.html`, which is the record of what each means.
There is no code diff (the only change is the decision page), so no cold review.
