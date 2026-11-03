# mendix-agentic

The suite: Josh's Claude Code plugin for building in any Mendix app over the Studio Pro connection
(the `mendix` MCP server). Every project turns it on; a new app gets it from the `mendix-starter`
plugin in the same repository, which needs it. Until 0.9.3 both were one plugin named
mendix-starter; its history is in `CHANGELOG.md`.

## What it does

- **Safety checks (hooks):**
  - a git guard: the Mendix checkout is never committed, destructive git is refused, and other
    git changes ask first;
  - Studio Pro commit and push refused, and running the app allowed per workspace;
  - a restore point before every model write;
  - a gate that holds the end of a turn until every written document passes `ped_check_errors`;
  - a write-time naming check;
  - read-only review agents;
  - an automatic backup of the workspace repo that never pushes a commit someone else authored.
- **Working process:** the gates (plan, build, review, prove, summary), `screen-demo` (a
  captioned recording of the change in the real app when review closes), `handoff`,
  `design-options`, `pre-commit-check`, `check-logs`, `release-runbook`, `deployment-summary`
  (the tickets a build carries, written up for management with their videos).
- **Autonomous mode:** `autonomous`, switched on per workspace. A ticket runs from plan to its
  pushed ticket branch with no person in the loop but two approvals on a review page (the plan,
  then the mirror); anything with no route is parked and shown. Proven on Studio Pro 11.12.6 and 11.12.2;
  other versions, 11.15 included, are refused until a project's onboarding proves them.
  It binds only a run's own sessions, and a project with its own rules, mirror and gates can
  name them so a run follows its steps (`reference/run.md`).
- **Authoring guide:** `studio-pro-authoring`, with what the connection can and cannot do,
  tested per Studio Pro version.
- **Optional:** `lint-toolkit`, the mxcli lint rules and shortcut commands, off unless a project
  turns it on (`"lint": { "enabled": true }`).

## Using it

A project turns the suite on at project scope (`mendix-agentic@mendix-agentic`) and describes itself
in `.claude/mendix-project.json`. New-app setup and the email, SSO and record-link add-ons are in the
`mendix-starter` plugin. Decisions behind every piece are in `docs/starter-decisions.md` at the
repository root. Tests: `node --test plugins/mendix-agentic/test/*.test.mjs`.
