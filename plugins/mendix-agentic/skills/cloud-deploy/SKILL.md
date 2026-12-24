---
name: cloud-deploy
description: Build a mendix-agentic app on Mendix Cloud and deploy a build to one of its environments, with Josh's saved token - build a commit that is on Mendix's server, deploy a finished build (on Production a finished backup first), check that the environment really runs it, say why when it doesn't start with the log lines, and put the previous build back when he says so. Use when Josh says "deploy", "deploy the latest to Acceptance", "build this commit", "make a package", "release to Production", "put the previous build back", "roll back", or "did the deploy finish". Not for reading logs (check-logs), the runbook before a release (release-runbook) or restoring data (cloud-backups).
---

# Build and deploy

Everything goes through `portal-access`: read its *Rules for every change* first; they hold here. `<portal>` is
`node "${CLAUDE_PLUGIN_ROOT}/skills/portal-access/scripts/portal.mjs"`, run from the workspace.

Only when Josh asked for it in this session. A build or deploy is never a step you add yourself after a commit or a
finished ticket, and a hands-off run or a subagent can't do either. Restoring data is `cloud-backups`.

## 1. Which build

- **"Deploy the latest to <environment>"**: build the newest commit on Mendix's server, then deploy that build. First compare
  it with the checkout (`git status -sb`, `git log origin/<branch>..`): work that isn't committed and pushed isn't in it. Say so if there is any.
- **Production:** the build that was tried on Acceptance (or whichever environment comes before it), not a new one. The plan
  says which other environments are running it, and which have it but are down; if none runs it, say that to Josh before you run it. For a real release, offer `release-runbook` first.
- **What is there:** `<portal> read packages` (each build's `Version`, `Status`, `PackageId`) and
  `<portal> read environments` (what each environment runs).

## 2. Build

```
<portal> plan build [--branch <name>] [--commit <sha>] [--version <x.y.z>]
```

Without options: the newest commit of `main`, as the version after the newest build (on a free app: after the build it runs). The commit must be on Mendix's server; if not, it
says so: it has to be pushed first (`version-control`). Mendix labels the commit with the version.
Tell Josh the lines it prints, then run its `run` command, on its own and **in the background** (a build takes minutes).
It ends with the package to deploy.

**A free app** has one environment, and building it is deploying it: what runs is replaced. `deploy` doesn't exist there.

## 3. Deploy

```
<portal> plan deploy --env <Environment> --package <PackageId or Version>
```

Tell Josh what it prints: what goes out, what runs now, that the app is offline while it restarts and people are signed out, and any waiting settings that
take effect. Then the `run` command, on its own and in the background.

- **Production:** it goes because he asked for it (`portal-access`, rule 4): "deploy the latest package to Production" is enough, so don't ask again. That covers the whole deploy: backup, copy, stop, start, check. If the backup doesn't
  finish, nothing is deployed and the app keeps running. Never offer to skip it.
- **Any other environment** runs without that, and without a backup. One that was given Production's data (`cloud-backups`) does need his own words too (`portal-access`, rule 4); tell him the deploy starts its
  scheduled jobs, and they could reach real people.

`DONE` means the environment is running that build; say that and nothing more. Whether the change works is
`cloud-dev-proof`'s or Josh's to see.

## 4. When it doesn't work

It stops at the step that failed and prints why, how the environment is now, the error lines from the log (or that the log couldn't be read, which isn't the same as no errors), and how to put the previous build back.

1. Tell Josh first whether the app is up or down, then why, in plain words with the log lines that show it.
2. **Never put the previous build back by yourself.** Ask. Say both sides: the new build may already have changed the database, going back
   **doesn't undo changes to the data**, and the old build may not run on it. Only restoring a backup undoes data (`cloud-backups`).
3. On his yes: plan and run the `deploy` it names. His answer is the words it needs (`portal-access`, rule 4), and Production makes a backup first again.
4. If only the copy was made ("goes live at the next restart"), tell him that: anyone who restarts the environment puts it live.

**Cut off** (the session closed, the connection dropped): `<portal> last` shows how far it got, and `<portal> read environments`
how things are. Look at both before anything is planned again; never repeat a step from memory.

## Not here

Mendix's own pipelines (they can't be listed with a token), settings, start, stop and scaling by themselves (`cloud-environment`), and Kubernetes or on-premises apps.

## Checks

Report as **passed**, **failed** or **not run**: the build finished; the backup finished (Production); the environment runs the build that was asked for.
