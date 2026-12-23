# Runbook data and where each phase comes from

Read this while filling `work/releases/<date>/runbook.json`. `templates/runbook-example.json` is a
complete, valid example; copy its shape.

## Shape

| Field | What goes in it |
|---|---|
| `app` | The app's name. The page title becomes "<app> Release Runbook". |
| `eyebrow` | `Mendix Cloud · <first env> → <production env>` |
| `range` | `[{k, v}]`: From (short sha, "<Prod name> today", package version), To (short sha, ref, commit count), Runtime, Built (today). |
| `envs` | 1 to 3 environments in the order they are deployed, each `{key, label, name}`: one-letter key, short tick label, Portal name. |
| `callouts` | The hard-to-undo items, one sentence each plus a bold instruction. Empty when there are none. |
| `phases` | The seven phases below, in order, numbered "1" to "7". Drop a phase only when it has no steps, and say so under `checked`. |
| step | `{id, env, tags, title, detail, ev}`. `env` is the keys it applies to (`"ap"`, `"p"`). `tags` are `[kind, text]` with kind `crit`, `warn`, `ok`, `where` or `""`; one `where` tag says where the step is done. `detail` is two to four plain sentences; `ev` names the commit, document or register row that proves it. |
| `open` | Questions only Josh can answer, each saying what settles it. |
| `checked` | Things looked at that need nothing, so Josh can see they were checked. |
| `footer` | What it was compiled from (commit range, Portal reads, date) and what it did not cover (uncommitted work). |

Allowed markup in `detail`, `callouts`, `open`, `checked`, `footer`: `code`, `strong`, `b`, `em`,
`ul`, `li`, `br`, without attributes. Everything else is escaped.

## The seven phases

**1. Fix before commit** (`when: "before commit"`). Things in the model or repo that must change
before the commit and the build. Sources:
- The whole-app error check (`ped_check_errors` with no filter on 11.15.x, `mx-check.mjs` on 11.12.x, on
  another version the whole-app shape its input schema asks for, 11.17.x's `check-errors` with neither filter):
  any error is a step.
- Every constant's model default against the register (the test switch must default to false;
  credential constants must be blank).
- Run configurations (`Settings$ProjectSettings` → configuration settings): any constant value in a
  configuration that looks like a real secret is a step, and the value is never copied into the page.
- Email templates, token-link pages and anything else the range touched that the ticket summaries
  flagged as unfinished.
- Uncommitted files and unpushed commits (`facts.checkout`): one step telling Josh they are not in
  the build.

**2. Prepare the environments** (`before deploy`). Sources:
- The register's changes since the deploy (`facts.register.changesSinceDeploy`): one step per
  changed or new row, naming the Portal screen and the value. Secrets say "set" and never a value.
- `facts.portal[*].findings`: every `constant-differs`, `event-differs`, `secret-blank`,
  `header-missing` and `doc-path-open` is a step; `constant-no-row` and `event-no-row` go under
  `open` (the register is missing a row).
- **Destructive startup work:** any migration in the range whose documentation says it deletes or
  rewrites data (and anything a ticket summary calls destructive) puts an on-demand backup step
  first in this phase, `env: "p"` plus every environment with real data, and a callout.
- Data checks the migrations need (counts to take before, records to fix by hand).
- Instance count, when the range adds or changes a pattern listed under "Assumes one instance" in
  `environments.md`.

**3. Deploy** (`deploy`). One step per environment order: build the To commit, deploy. Mention the
runtime version and anything that blocks the build. Claude does this step only when Josh asks for it, with
`cloud-deploy`; Production also waits for his yes in the permission box.

**4. Check the first startup** (`after first startup`). The exact log lines each new or changed
after-startup flow and migration writes (log node, level and message as written in the flow), and
what a failure looks like. Steps that must be run by hand once (an admin "backfill" button).

**5. Scheduled events** (`after first startup`). Every new, renamed or changed event and every event
whose register state differs from the Portal. New and renamed events start disabled on Cloud; say
so. Give the real local run time from the register.

**6. Smoke test** (`after deploy`). Sign in as each role and open its home page; walk every flow the
range changed, by role; for token links, open a fresh link, an expired link and a used link; for
email, send one real message in the first environment and check it arrives with working links.

**7. Tell people** (`at deploy`). From `environments.md` → People and from the ticket summaries:
who notices a change in behaviour, lost access, renamed things or links that stop working.

## Hard-to-undo callouts

A callout is anything that cannot be undone by deploying the previous package: data deleted or
rewritten at startup, emails sent to real people, links revoked, access removed from people who
were using it, a guard that is the only thing standing between a test tool and production data.
