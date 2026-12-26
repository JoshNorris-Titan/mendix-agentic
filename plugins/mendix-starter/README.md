# mendix-starter

Creates a new Mendix app already set up on the **mendix-agentic** suite, unattended from one kickoff
line, and adds features to it afterwards. Turning it on turns the suite on too: it declares
`mendix-agentic` 3.6.0 or newer 3.x as a dependency.

## What it does

- **`new-mendix-project`** runs the setup steps in order: `scaffold-workspace`,
  `scaffold-model-structure`, `scaffold-security`, `scaffold-core-module`, `scaffold-theme`,
  `scaffold-verification`, then step 9 (environments, `new-mendix-project/reference/environments.md`). The workspace it writes turns
  on `mendix-agentic` and `mendix-starter` at project scope.
- **Add-ons:** `add-email`, `add-token-links`, `add-sso`.

## How it uses the suite

The setup steps call the suite's tools (running the app, reading units, the unit-test runner, the
cloud reader, the hooks) through `scripts/suite.mjs`, which finds the installed suite and runs the
script inside it: `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/app-run.mjs`.

Setup also writes through Studio Pro's model service (the scheduled events, with the suite's `jobs.mjs`). Its
workspace step switches the service's settings on (the suite's `setup.mjs`), reopens the Studio Pro Josh created the
app in once through the suite so the service runs (`revive.mjs --model-service`), and records setup's own write
approval (`setup-approval.mjs begin`, which marks the setup as under way, then `start`, ended with `end` after the
final pass). That approval is for the app's setup
only: never a hands-off run, never once ticket work starts, at most 24 hours at a time.

Decisions behind every piece are in `docs/starter-decisions.md` at the repository root. History
before 1.0.0, when the suite and the starter were one plugin, is in the suite's `CHANGELOG.md`.
