---
name: scaffold-environments
description: Set up the environments and release layer of a mendix-starter app — writes docs/environments.md (each Mendix Cloud environment, its purpose, whether it may hold real data, what may run against it, alert recipients, who to tell, the first-deploy hardening checklist) and docs/environment-register.md (the intended Portal value of every constant, scheduled event and HTTP header per environment), sets up the read-only Portal token, and checks the register against the Portal. Use when new-mendix-project reaches its environments step, when Josh says "set up the environments", "add an environment", "check the register", "run the hardening checklist", or before an app's first deploy.
---

# Environments and the register

> **Paths.** `${CLAUDE_PLUGIN_ROOT}` below is the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds this skill's `skills/` folder), even when this file is read as plain text rather than loaded as a skill. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

Two workspace docs, both in `docs/`:

- `environments.md`: what each Cloud environment is for, whether it may hold real data, what may
  run against it, who gets alerts and who hears about releases, and the first-deploy hardening.
- `environment-register.md`: one row per constant, scheduled event and HTTP header, with the
  value each environment should have.

Nothing here writes to the app or to the Portal. Portal changes are always Josh's; Claude reads the
Portal only through the suite's `release-runbook/scripts/cloud-read.mjs` (GET only, `mx:deployment:read`).
Never use Mendix's hosted deploy MCP server: it needs write scope and can deploy, stop and
restore.

## When it runs

Step 9 of new-mendix-project is **skipped by default** (`new-mendix-project/defaults.md`). The
setup run records it in `work/setup.md` as "skipped: needs a `mx:deployment:read` token and
alert recipients" and lists it under "Before the first deploy" in the final report. It runs
only when the kickoff says `with environments`, or later when Josh asks for it.

Until then the register already exists: `scaffold-core-module` and `scaffold-verification`
create `docs/environment-register.md` from this skill's template with no environment columns and
add their rows. Running this skill adds the columns and `environments.md`.

This is the one setup step that may ask, because the token and the recipients are Josh's.

## 1. Ask Josh, in one message, with defaults

- **Cloud project ID and subdomain** (Portal → the app → General). Default: "not deployed yet";
  the docs are still written and the Portal checks report "not run".
- **Environments**: default the licensed trio `Test`, `Acceptance`, `Production` (a free app has
  one). For each: purpose; **real data?** (default: Production yes, others no); what may run
  against it (default: test tools and automated tests on Test only; manual acceptance on
  Acceptance; nothing extra on Production); custom domain; instance count (default 1).
- **Alert recipients** per environment, and **who to tell** at a release (internal and client).
- The business time zone is read from `work/setup.md` (the resolved defaults), never asked.

## 2. Write the docs

Copy `templates/environments.md` and `templates/environment-register.md` to the workspace's
`docs/`. Replace every `{{PLACEHOLDER}}`: one environments row and one people row per environment;
`{{ENV_COLUMNS}}` becomes the environment names joined with ` | `, `{{ENV_COLUMN_RULE}}` one `---|`
per environment, `{{ENV_BLANKS}}` one empty cell per environment. Environment names must match the
Portal exactly (the checker matches on them).

**Assumes one instance**: list the app's patterns that break with two instances (a scheduled job
guarded by an in-memory flag, an in-app queue guard). For a new app, write "None yet" and add to
it as patterns arrive.

## 3. Fill the register from the live model

Read-only over the Studio Pro connection:

- **Constants**: `ped_find_document` with `Constants$Constant` in each of the app's own modules
  and each Marketplace module that needs a value (Encryption, Email Connector, OIDC), then
  `ped_read_document` for `defaultValue` and `exposedToClient`. One row each. Credential and key
  constants: `Secret` yes, model default blank, `set` in every environment. A non-blank default on
  a secret is a finding for Josh: it is committed with the app. A secret exposed to the client is
  a finding too.
- **Scheduled events**: not addressable over the connection on 11.15.0
  (`Unknown document type 'ScheduledEvents$ScheduledEvent'`, seen 2026-10-22). Read them from
  disk with the suite's `studio-pro-authoring/scripts/read-unit.mjs`, cross-checked with Core's
  scheduled-events doc (`scaffold-core-module`) and, once deployed, `cloud-read.mjs settings
  <Env>`.
- **Run configurations**: read `Settings$ProjectSettings` → configuration settings. Any real
  secret in a configuration's constant values is a finding for Josh (it is committed with the
  app); never copy the value into a doc or a reply.
- **HTTP headers**: add the rows the add-ons need (`Referrer-Policy: no-referrer` from
  `add-email` and `add-token-links`). None by default.

Ask Josh for the intended per-environment value of each row whose default is not obviously right.
The test switch (`Core.CONST_IsTestEnv`) is `false` (`default`) everywhere except environments
where the doc says test tools may run.

## 4. The read-only token (Josh)

Tell Josh, once per machine: create a personal access token in Mendix Profile → Personal Access
Tokens with **only** `mx:deployment:read` (Deployment Mendix Cloud), then run
`setx MENDIX_PAT <token>` in a terminal. Claude never sees, stores or echoes it. API keys are not
used (support ends 2027-02-01).

## 5. Check against the Portal

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/release-runbook/scripts/cloud-read.mjs check-register
```

Exit 0 means every environment matches; exit 3 lists findings per environment
(`constant-differs`, `secret-blank`, `event-differs`, `constant-no-row`, `header-missing`,
`doc-path-open`, ...). Secret values are never printed. Hand each finding to Josh as the Portal
change to make, or fix the register if the Portal is right. Not deployed yet: report "not run".

## 6. First-deploy hardening

At each environment's first deploy (or now, if already deployed), walk the hardening table in
`environments.md` with Josh. The `-doc` paths, root URL, register and headers are checked by
`check-register`; the rest are Portal screens Josh confirms. Tick each with the date.

## 7. Standing rules

Nothing to add to `CLAUDE.md`: the standing rules for environments are in the suite's
`mendix-agentic:release-runbook` skill. Only a rule that is this app's own (an environment it
doesn't have, data it may hold) goes in the project's `CLAUDE.md`, under "This project's rules".

## Checks

Report each as passed, failed or not run, with what it showed:

1. **Docs written**: both files exist, no `{{` left, environment names match the Portal (or "not
   deployed yet" is recorded).
2. **Register complete**: every constant found over the connection has a row; every secret is
   blank in the model and `set` in each environment.
3. **No secrets in run configurations**: the configuration read found none.
4. **Token works**: `cloud-read.mjs envs` lists the environments (not run before Josh sets
   `MENDIX_PAT`).
5. **Register matches the Portal**: `check-register` exits 0, or every finding is handed to Josh.
6. **Hardening**: every row ticked for every deployed environment, or the open rows listed for Josh.
