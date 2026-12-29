# Step 9: environments and the register

This is step 9 of `new-mendix-project` (it was the `scaffold-environments` skill until starter 2.1.0). Read it
when the kickoff says `with environments`, or when Josh says "set up the environments", "add an
environment", "check the register", "run the hardening checklist", or before an app's first deploy.

> **Paths.** `${CLAUDE_PLUGIN_ROOT}` below is the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds its `skills/` folder), even when this file is read as plain text rather than loaded as a skill. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

Two workspace docs, both in `docs/`:

- `environments.md`: what each Cloud environment is for, whether it may hold real data, what may
  run against it, who gets alerts and who hears about releases, and the first-deploy hardening.
- `environment-register.md`: one row per constant, scheduled event and HTTP header, with the
  value each environment should have.

Nothing in this step writes to the app or to the Portal: it reads the Portal through the suite's
`release-runbook/scripts/cloud-read.mjs` (GET only). A Portal change that comes out of it is made
afterwards, when Josh asks for it, with the suite's own skills:

| Change | Skill |
|---|---|
| Constants, scheduled events, custom runtime settings, start, stop, restart, scaling, tags, webhooks | `mendix-agentic:cloud-environment` |
| Building a package and deploying it | `mendix-agentic:cloud-deploy` |
| Making, downloading, restoring and deleting backups, emptying an environment | `mendix-agentic:cloud-backups` |
| The team, roles, permissions per environment, the technical contact; making or deleting a project | `mendix-agentic:portal-project` |

Each change is shown first, and `mendix-agentic:portal-access` (*Rules for every change*) has the rules.
**Josh's own request** is what lets a change to Production or the whole company (a
webhook too, on any app) go, and anything that destroys data or changes people's access; he doesn't type a code.
What can't be undone (deleting something, emptying an environment, changing his own access) is shown to him first and waits for a plain yes. A hands-off run or a subagent only looks. **Josh's own, in the Portal,** is what no skill does: HTTP headers, path
access restrictions, custom domains, alert recipients, environment variables and the admin password.
Never use Mendix's hosted deploy MCP server: it needs write scope and can deploy, stop and
restore.

## When it runs

Step 9 of new-mendix-project is **skipped by default** (`new-mendix-project/defaults.md`). The
setup run records it in `work/setup.md` as "skipped: needs Josh's Mendix token and
alert recipients" and lists it under "Before the first deploy" in the final report. It runs
only when the kickoff says `with environments`, or later when Josh asks for it.

Until then the register already exists: `scaffold-core-module` and `scaffold-verification`
create `docs/environment-register.md` from `new-mendix-project/templates/environment-register.md` with no environment columns and
add their rows. Running this step adds the columns and `environments.md`.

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

Copy `${CLAUDE_PLUGIN_ROOT}/skills/new-mendix-project/templates/environments.md` and `.../environment-register.md` to the workspace's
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
- **Scheduled events**: the connection has no tool for them, but the suite's `jobs.mjs` reads
  them through the model service (`jobs.mjs show event <Module.Event>`; it also creates and changes
  them, `scaffold-core-module/reference/scheduled-jobs.md`). Without the model service, read them
  from disk with the suite's `studio-pro-authoring/scripts/read-unit.mjs`. Cross-check with Core's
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

## 4. The token (Josh, once per machine)

Every project on the machine uses Josh's one saved token. `mendix-agentic:portal-access` says whether it is there
(`token status`), what to tick when he makes one, and how it is stored: he saves it in a text file and the skill
encrypts it. Claude never prints it or asks for it in the chat. API keys are not used (support ends 2027-02-01).

## 5. Check against the Portal

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/release-runbook/scripts/cloud-read.mjs check-register
```

Exit 0 means every environment matches; exit 3 lists findings per environment
(`constant-differs`, `secret-blank`, `event-differs`, `constant-no-row`, `header-missing`,
`doc-path-open`, ...). Secret values are never printed. Tell Josh each finding. If the register
is right, offer the Portal change: a constant or scheduled event through `mendix-agentic:cloud-environment`, a header
or a `-doc` restriction by Josh in the Portal. If the Portal is right, fix the register. Not deployed yet: report "not run".

## 6. First-deploy hardening

At each environment's first deploy (or now, if already deployed), walk the hardening table in
`environments.md` with Josh. The `-doc` paths, root URL, register and headers are checked by
`check-register`; the rest are Portal screens Josh sets and confirms himself. Tick each with the date.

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
4. **Token works**: `cloud-read.mjs envs` lists the environments (not run before Josh's
   token is stored).
5. **Register matches the Portal**: `check-register` exits 0, or Josh has been told every finding.
6. **Hardening**: every row ticked for every deployed environment, or the open rows listed for Josh.
