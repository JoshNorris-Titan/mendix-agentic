---
name: release-runbook
description: Before a release of a mendix-agentic app to Mendix Cloud, read what is running in production (Deploy API, looking only), diff the commits since, and write a local runbook page in Titan Time's runbook format — fix before commit, Portal changes from the environment register, backup before destructive startup work, deploy, expected first-startup log lines, scheduled events, smoke test, who to tell. Read-only; it never deploys. Use when Josh says "release runbook", "what do I need to do to ship this", "prepare the release", "what's changed since prod", or at the first release of a new app. Also read its standing rules before any work on Cloud environments, the Portal, constants or the environment register.
---

# Release runbook

Read-only from start to finish. It never deploys, never changes a Portal setting, never restores a
backup and never commits. The only Cloud access is `scripts/cloud-read.mjs`, which can send GET
requests only. Josh's token may be allowed to do more; this skill isn't. A change in the Portal goes
only through `mendix-agentic:portal-access` and its rules. Never use Mendix's hosted deploy MCP server:
it can deploy, stop and restore with none of the suite's stops.

The runbook is not a gated change: it touches nothing in the model. If it finds something that
needs a model fix, that fix is a step in phase 1 and, when Josh wants Claude to make it, a new
piece of work that starts with the Project Manager.

## Standing rules, every session

- `docs/environments.md` says what each Cloud environment is for, whether it may hold real data
  and what may run against it. `docs/environment-register.md` holds each constant's, scheduled
  event's and header's intended Portal value per environment: change it in the same change as the
  model, then the Portal.
- Never restore a production backup into a non-production environment, and never suggest it. The one exception: Josh asks for it himself and the
  project's own rules don't forbid it; then `mendix-agentic:cloud-backups` does it, with the yes he types. No secrets in the model or
  in run configurations.
- Claude reads the Portal through `scripts/cloud-read.mjs` and `mendix-agentic:portal-access`, never
  Mendix's hosted deploy MCP server. A change in the Portal goes only through portal-access: its fixed
  list, shown first, with a yes Josh types where its rules ask for it. Deploying is `mendix-agentic:cloud-deploy`, backups `mendix-agentic:cloud-backups`,
  settings, start, stop and webhooks `mendix-agentic:cloud-environment`. Cloud
  health is `mendix-agentic:check-logs`.

## Needs

- `docs/environments.md` and `docs/environment-register.md` in the workspace
  (written by the environments step of `mendix-starter:new-mendix-project` for an app the starter made). Without them,
  stop: run that step if the starter is installed, otherwise tell Josh the two files are missing
  and what they must hold (`docs/environments.md`: each Mendix Cloud environment and its app id;
  the register: each environment's constants and scheduled events). When the register is missing or can't be read,
  `release` still gives the other facts, with a note that says which and an empty `facts.portal`: tell Josh, and don't write
  the runbook from them, since its Portal steps would be missing.
- Josh's saved token (`mendix-agentic:portal-access`). If the script prints `NO-TOKEN`, give Josh the
  line it prints and stop. Never look for a token on disk, never echo one.
- Studio Pro open on the app, for the live reads in step 3.

## 1. Gather the facts

From the workspace root:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/release-runbook/scripts/cloud-read.mjs" release --out work/releases/<yyyy-mm-dd>/facts.json
```

It reads every environment and the package each runs (Deploy API v4), finds the production
package's commit through its version tag in the checkout (the script runs `git fetch --tags` itself; it
adds the remote's tags and changes nothing else), lists the
commits from there to `origin/main`, counts uncommitted and unpushed work, collects the workspace's
register changes and plan files since the production package was built, and compares every
environment's constants, scheduled events, HTTP headers and `-doc` restrictions with the register.
Options: `--env <Name>` when production is not flagged as such, `--to <ref>` for another target,
`--from <sha>` when the tag is not found (ask Josh for the commit the package was built from;
Portal → Environments → the package's details). The tag lookup is unverified on 11.15 Git apps.

Read `facts.json` → `notes` first; each note is either a phase 1 step or a question for Josh.

## 2. Read the range

- The commit subjects and the workspace's plan files and ticket summaries for the tickets they
  name (`facts.register.plansTouched`, `work/plans/`). These say what each change was for.
- `facts.changedAreas`: which parts of the checkout moved (`mprcontents` for the model,
  `javasource`, `theme`, `resources`, `userlib`, `vendorlib`, `widgets`).

## 3. Read the live model for what the range touched

Over the Studio Pro connection, read-only (Studio Pro on the To commit; if it is on another commit,
say so in the footer):

- The whole-app error check: `ped_check_errors` with no filter (`{}`) on 11.15.x; on another version (11.17.x, or
  none set), the whole-app shape its input schema asks for (11.17.x: `(check-errors)` with neither filter, through
  `lisp_run_script`, `studio-pro-authoring/reference/studio-pro-11.17.md`); on 11.12.x, which has no
  whole-app form over the connection, `mx check` on the checkout instead
  (`node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/mx-check.mjs"`, read-only, about 10 s, Studio Pro
  may stay open), never a sweep of every document (`studio-pro-authoring/reference/expressions-and-errors.md`,
  *The whole-app check on 11.12.x*). It reads the saved checkout, so it checks the To commit only when the checkout
  is on it; uncommitted work is in it too (say so in the footer).
- Every constant's model default and every scheduled event (enabled flag, interval, time zone)
  against the register rows.
- The after-startup flow and everything it calls; every migration flow in the range. A migration
  whose documentation says it deletes or rewrites data is destructive.
- Run configurations (`Settings$ProjectSettings`, configuration settings) for secrets. Never copy a
  value into the runbook.
- Project security (security level, guest access, demo users) and any role or access change the
  ticket summaries mention.
- Email templates and token-link flows when the range touched them (`add-email`, `add-token-links`).

## 4. Write the runbook page

1. Fill `work/releases/<yyyy-mm-dd>/runbook.json` following `reference/runbook-data.md` (copy the
   shape of `templates/runbook-example.json`). One step per action; every step says where it is
   done and what proves it.
2. Render it and open it (Josh's rule: a local file in the browser, never a published link):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/release-runbook/scripts/write-runbook.mjs" work/releases/<yyyy-mm-dd>/runbook.json work/releases/<yyyy-mm-dd>/<app>-release-runbook.html
   Start-Process "<workspace>\work\releases\<yyyy-mm-dd>\<app>-release-runbook.html"
   ```

3. Give Josh the full path.

## 5. Report

Quiet mode: two numbered lists.

1. **Runbook**: the full path; the commit range and count; the hard-to-undo items; each check
   below as passed, failed or not run.
2. **Next steps**: what is Josh's (fixes before commit, Portal changes, the backup, the deploy
   itself) and the open questions.

## Checks

| Check | Passed when |
|---|---|
| Production read | `facts.json` has the production environment and its package version |
| Deployed commit found | `facts.deployed.commit` is set, or Josh gave `--from` |
| Register compared | `facts.portal` has an entry per environment with no `error` |
| Whole-app error check | `ped_check_errors` (11.15.x), `mx-check.mjs` (11.12.x) or the shape another version's input schema asks for (11.17.x: `check-errors` with neither filter) reports no errors, or each error is a phase 1 step |
| Destructive work covered | every destructive migration has a backup step before deploy and a callout |
| Page written | `write-runbook.mjs` printed the path and the page opened |
