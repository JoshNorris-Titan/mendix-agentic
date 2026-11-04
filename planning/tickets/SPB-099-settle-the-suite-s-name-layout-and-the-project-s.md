---
id: SPB-099
title: "Settle the suite's name, layout and the project settings it reads"
type: spike
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-098]
requested_by: 
---

# SPB-099 — Settle the suite's name, layout and the project settings it reads

## Context

With the inventory sorted (SPB-098), settle the shape before moving anything: the suite plugin's
name, how the repo holds the two plugins, and the project settings the suite reads (what a project can
change or switch off, and how its own rules layer over the suite's defaults).

The starting list is the 13 settings on `reviews/spb-098-sort.html`. Josh's answers there add: the
gate shape stays seven gates, with a project able to name or skip steps (question 5); the lint and
shortcut-command toolkit is an optional piece a project turns on (question 4); the add-ons stay with
the starter (question 3). The ported additions bring settings of their own: proof on cloud dev on or
off (p1), limits on outward-facing wording (t3), and the Jira board (t1). Also decide here where this
project's plan and tickets live from now on (SPB-098 Gate 1 question 2), and how the mirror's
machinery comes from one versioned place instead of a copy per project.

## Acceptance criteria

- [x] The suite's name and the repo layout for the two plugins are decided and recorded
- [x] The project settings the suite reads are written down field by field, with defaults
- [x] The order of precedence between suite defaults and project rules is written down
- [x] How the mirror's machinery is versioned is decided
- [x] Where this project's plan and tickets live is decided
- [x] Josh has approved all of the above

## Notes

Gate 1 approved 2026-11-03: name `mendix-agentic`; propose renaming the repository to match.
Estimate grows from S to M (two extra decisions and a longer settings list).

**Research (2026-11-03).** The proposal is `reviews/spb-099-proposal.html`.
- Settings read today: `plugin/skills/autonomous/scripts/config.mjs` (name, checkout, mpr,
  mcpPort, studioProVersion, workflow.{rules,mirror,steps,tests,roleScreens}, autonomous.*,
  mirror.mendixInstall) and `plugin/hooks/lib.mjs` `loadProject` (checkout, defaulting to "app",
  where config.mjs defaults to "main"; allowRunApp; workflow; name; mpr). `auto-push.mjs` turns on
  wherever `.claude/mendix-project.json` exists.
- Claude Code plugin docs (claude-code-guide agent, code.claude.com, 2026-11-03): `dependencies`
  in plugin.json is supported, and a dependency starts enabled; one marketplace can list plugins in
  subfolders, each with its own version, and version ranges resolve against `<plugin>--v<version>`
  tags; a project can pin a GitHub marketplace by `ref`, with `autoUpdate` per marketplace;
  SessionStart output reaches context, capped at 10,000 characters per output (over that it becomes
  a path plus a 2,000-character preview); a plugin-root CLAUDE.md is not loaded; plugin renames
  have a `renames` map, but a marketplace rename has no documented migration.
- The starter-written general sections in Ameristar's `CLAUDE.md` come to 10,297 characters of
  12,784 (`wc -c`), over the SessionStart cap.
- The mirror template (2.8 MB) mixes machinery (`src/app`, `src/components`, `src/data`,
  `src/expr`, `src/model`, `scripts/`, `translator/`) with project content (`src/flows/generated`,
  `src/pages/proposed`, overrides, fixtures, theme, baselines).
- This folder has no git remote (`git remote -v` is empty); spikes/ is 41 MB.

**Decided (Josh, 2026-11-03, pasted from the proposal's Copy answers). All six approved as recommended.**
The proposal page is the record; in short:
1. Repository renamed to `mendix-agentic`; marketplace `mendix-agentic` lists `plugins/mendix-agentic`
   (the suite, starting at 1.0.0) and `plugins/mendix-starter` (the starter, with a `dependencies`
   entry on mendix-agentic 1.x). Tags are `<plugin>--v<version>`. The lint toolkit is `lint/`, the
   mirror machinery `mirror/`, and the always-on core `core.md`, all in the suite.
2. The 31 settings and their defaults as listed on the page; new fields default off for an existing
   project; the checkout default becomes "main" in both readers; auto-push becomes `backup.autoPush`.
3. Precedence: Josh in the session, then project rules (`workflow.rules`), then project settings,
   then suite defaults. Josh's global instructions apply alongside and are never overridden. The safety
   floor (no destructive git, a restore point before writes, the error gate, read-only reviewers, no
   commit or push over the Studio Pro connection outside a hands-off run set to) can only be loosened
   by a named setting or by Josh for one session.
4. Mirror machinery: a managed copy, installed and upgraded by the suite, fingerprinted and locked.
5. General instructions: a short core (at most about 5,000 characters, enforced by a test) injected
   at session start; the longer sections move into the matching suite skills.
6. This plan moves to `planning/` in the mendix-agentic repository; box-era pages and spikes stay
   here as an archive; ticket ids continue.
