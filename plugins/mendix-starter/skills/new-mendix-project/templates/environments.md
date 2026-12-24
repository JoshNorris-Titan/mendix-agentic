# {{NAME}}: environments

Every Mendix Cloud environment this app runs in: what it is for, whether it may hold real data, and
what may run against it. The intended value of every constant and scheduled event per environment is
in `environment-register.md` next to this file. Change the Portal only after changing the register.

## Facts

| Fact | Value |
|---|---|
| Mendix Cloud project ID | {{CLOUD_PROJECT_ID}} |
| App subdomain | {{CLOUD_SUBDOMAIN}} |
| Cloud type | {{CLOUD_TYPE}} |
| Business time zone | {{TIME_ZONE}} |
| Portal access | Josh's one saved token, kept encrypted for his Windows user (`mendix-agentic:portal-access`). Never in a file of this project. |

## Environments

| Environment (Portal name) | Purpose | URL (root URL / custom domain) | Real data? | What may run against it | Instances |
|---|---|---|---|---|---|
{{ENVIRONMENT_ROWS}}

"Real data" means personal or client data from real people. An environment marked **No** never
receives it: no production backup restored into it, no copies of real records, no real customer
addresses on its email account.

"What may run against it" names everything allowed beyond normal use: the test switch
(`CONST_IsTestEnv`) and the seed and reset flows it unlocks, automated test runs, load tests,
outbound email to real people, Claude's read-only log and settings reads. Anything not listed is
not allowed there.

## Standing rules

1. **Never restore a production backup into a non-production environment.** Restore only into the
   environment the backup came from. Copying real data down needs an anonymisation step this app
   does not have.
2. **No secrets in the model.** Credential and key constants ship blank in the model and are set,
   masked, in the Portal per environment. Run configurations in Studio Pro hold no real secret,
   because they are committed with the app.
3. **The test switch fails closed.** `CONST_IsTestEnv` defaults to false and is true only where the
   table above says test tools may run. Seed and reset flows also refuse to run when the app's
   root URL is a production URL.
4. **The Portal value wins.** A new deploy does not change a constant already set in the Portal and
   does not switch a scheduled event on. A renamed scheduled event starts disabled. The register
   says what each should be; the release runbook checks it.
5. **Back up before destructive startup work.** A release whose startup deletes or rewrites data
   gets an on-demand backup of that environment first (Portal → Backups → Create Backup; kept
   three months).
6. **One instance unless the app is ready for more.** Patterns that assume one instance are listed
   below; scaling out needs them checked first.

## Assumes one instance

{{SINGLE_INSTANCE_PATTERNS}}

## Known log noise

Log lines that are expected in this app and not worth reporting; `check-logs` filters these
before it digests a day's log. One line each: the message pattern, the environment(s), why it is
harmless.

- (none yet)

## People

| Environment | Alert recipients (Portal → Alerts) | Who to tell at a release |
|---|---|---|
{{PEOPLE_ROWS}}

## First-deploy hardening

Run once per environment at its first deploy, and again when an environment is added. Each line is
a Portal setting Josh changes or confirms, except constants and scheduled events, which Claude can
change when he asks (`mendix-agentic:cloud-environment`; Production waits for a yes he types). Claude can check the ones
marked *(Claude checks)* with read-only calls. Tick with the date.

| Check | {{ENV_COLUMNS}} |
|---|{{ENV_COLUMN_RULE}}
| Documentation endpoints (every path ending `-doc`: `/rest-doc/`, `/odata-doc/`, `/ws-doc/`, `/api-doc/`) keep the preset **Deny all access** restriction (Environment Details → Network/Connectivity → Path Based Access Restrictions). *(Claude checks: an anonymous request gets 403.)* | {{ENV_BLANKS}} |
| Root URL is the address users and emailed links use; the custom domain is added if the client has one. *(Claude checks: the environment URL the Deploy API reports.)* | {{ENV_BLANKS}} |
| Alert recipients set as in **People** above (Portal → Alerts). | {{ENV_BLANKS}} |
| Instance count recorded in the table above, and 1 where a pattern assumes one instance. | {{ENV_BLANKS}} |
| MxAdmin password changed (Environment Details → More Options → Change Admin Password) and stored only in the team's password manager. | {{ENV_BLANKS}} |
| Security level is Production and demo users are off (checked in the model, not the Portal). | {{ENV_BLANKS}} |
| Every constant and scheduled event matches the register. *(Claude checks.)* | {{ENV_BLANKS}} |
| HTTP headers from the register are set (Environment Details → Network → HTTP Headers). *(Claude checks: response headers.)* | {{ENV_BLANKS}} |
