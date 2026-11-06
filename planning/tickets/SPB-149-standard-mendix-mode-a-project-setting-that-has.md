---
id: SPB-149
title: "Standard Mendix mode — a project setting that has the suite build with Mendix's own widgets"
type: story
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, setting]
depends_on: []
requested_by: 
---


# SPB-149 — Standard Mendix mode — a project setting that has the suite build with Mendix's own widgets

## Context

Josh asked for this on 2026-11-04. The suite's default approach is to avoid Mendix's pre-built
widgets where it can: tables are hand-built on a CSS grid instead of Data grid 2
(`studio-pro-authoring/reference/grid-tables.md`), and the starter's rules steer the same way for
other widgets. Josh likes that workflow and wants it kept as the default. But some clients expect
the standard Mendix tools (Data grid 2 and the other stock and Marketplace widgets) because that is
what they know and maintain. On those projects the suite's push towards hand-built widgets is the
wrong advice.

The mode is named **standard-mendix-mode**. A project turns it on in its `.claude/mendix-project.json`;
off by default, so every project that doesn't set it keeps today's behaviour. When it is on, the
suite's builder, reviewer, plan gates and authoring guide prefer Mendix's own widgets and stop
flagging their use as a deviation. The safety checks around those widgets (for example, the Data
grid 2 styling that the connection can't write back, in `model-preflight.mjs`,
`after-page-write.mjs` and `page-guard.mjs`) stay on in both modes.

This is a suite switch rather than a project rule, per the repo rule that a need more than one
project could share becomes a switch in the suite. If it isn't done, a standard-widget project gets
hand-built tables it didn't want, or has to fight the suite's advice on every screen ticket.

## Acceptance criteria

- [ ] `mendix-project.json` accepts a standard-mendix-mode setting (exact key settled at Gate 1), off by default, and the settings reader and `workspace-doctor.mjs` know it
- [ ] Every place in the suite that steers away from Mendix's pre-built widgets is listed in Notes (agents, skills, reference pages, hooks, lint rules, starter rules), with what each does in each mode
- [ ] With the mode on, the builder and the plan gates choose Mendix's standard widgets (Data grid 2 for tables, and the stock equivalents for the rest of the list), and the reviewer doesn't raise their use as a finding
- [ ] With the mode off, behaviour is unchanged: the plugin's tests pass as before and a hand-built table is still what a table request produces
- [ ] The Data grid 2 styling checks run the same in both modes
- [ ] The authoring guide has a standard-mode section saying which recipe to follow for each widget (Studio Pro's own `page-gen-common` patterns, including its `datagrid.md`, in place of the starter's replacements)
- [ ] Proven on the throwaway app (SPB-011): one screen ticket's plan and build with the mode on uses Data grid 2, and with it off uses the hand-built table
- [ ] Shipped as a plugin release: version bumped, `CHANGELOG.md` says what a project gets and how to turn the mode on, `README.md`'s settings table lists it, and `research-notes.md` / `.html` updated

## Notes

- Turning it on for WebCoQuote is SPB-150.
- Open for Gate 1: whether the starter (`mendix-starter`) should offer the mode at kickoff for a new
  app, or whether that waits until a new client project needs it.
