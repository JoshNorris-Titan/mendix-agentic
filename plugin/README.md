# mendix-starter

Josh's Claude Code plugin for building Mendix apps over the Studio Pro connection (the `mendix`
MCP server), Studio Pro 11.15 and later.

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
- **Setup:** `new-mendix-project` runs workspace, model structure, security, Core module, theme,
  UI mirror, verification and environments in order.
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
- **Add-ons:** `add-email`, `add-token-links`, `add-sso`.

## Using it

A workspace created by `scaffold-workspace` turns the plugin on at project scope. Decisions behind
every piece are in `docs/starter-decisions.md` at the repository root. Tests:
`node --test plugin/test/hooks.test.mjs plugin/test/naming.test.mjs plugin/test/screen-demo.test.mjs`.
