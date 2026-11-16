---
name: check-logs
description: Pull a mendix-agentic app's recent Mendix Cloud runtime logs through the Deploy API with a read-only personal access token, and report its health — status, deployed build, restarts, and every critical, error and warning grouped and explained in plain terms, with recurring problems called out. Read-only. Use when Josh says "/check-logs", "check the logs", "how is the deployment doing", "is prod healthy", "anything in the cloud logs", after a deploy to see whether it came up clean, or to prove a scheduled job's real fire time on Cloud.
---

# Check logs — cloud deployment health

Read-only. It never restarts, deploys or changes an environment, and it is **not** a gated
change: it touches nothing in the model, so run it straight through and report. If it finds
something that needs a model fix, that fix enters the gates at Gate 1 like any other; say so,
don't start it.

## 1. The token

A personal access token with **only** the `mx:deployment:read` scope, in Josh's Windows user
environment as `MENDIX_PAT` (the same token the starter's environments step and `release-runbook` use), read by the suite's shared Mendix Cloud client (`lib/mendix-cloud.mjs`).
Sent as `Authorization: MxToken <token>`. Never in a repo, never echoed, never pasted into a
reply; the script reads it from the user environment itself, so a shell started earlier still
finds it. If the script prints `NO-TOKEN`, stop and give Josh its line; do not look for a token
on disk. The old `Mendix-Username` / `Mendix-ApiKey` headers are not used: API key support ends
2027-02-01. Do not use Mendix's hosted deploy MCP server for this: it needs write scope and can
deploy, stop and restore.

## 2. Pull

```
node "${CLAUDE_PLUGIN_ROOT}/skills/check-logs/scripts/fetch-logs.mjs" --env <Environment> --days 2 --out "<scratchpad>/logs-<yyyy-MM-dd>"
```

- **Environment**: the one Josh names; otherwise `cloud.logEnvironment` in
  `.claude/mendix-project.json`; otherwise `cloud.environments.production`; otherwise `Production`. Read another environment only when he
  names it, each as its own call. Running `/check-logs` is his go-ahead to read that
  environment's logs. If a call is refused by the permission check, report it and stop; do not
  retry it in another shape or fall back to another environment.
- **Days**: default 2 (UTC; today's file is partial). "This week", "since Monday" set `--days`.
- **The app**: from `.claude/mendix-project.json` (`cloud.subdomain`, or `cloud.appId` looked up
  to its subdomain) or `docs/environments.md`; `--app` / `--subdomain` override.
- `--offline` re-digests the files already in `--out` without calling the API.

It prints status, model version and package; each day's level counts; every runtime start and
shutdown; and every WARNING / ERROR / CRITICAL **grouped by message** with a count, first and
last time, and the exception line under it. The raw files stay in `--out` for `grep` when a
group needs its stack trace.

One more cheap read: `git -C <checkout> log --format='%h %ad %s' --date=iso -8` to match
restarts to the commits that were deployed.

## 3. Read it

For each group, decide which kind it is; that judgment is what the report is for:

| Kind | What it looks like | How to report |
|---|---|---|
| **Problem** | CRITICAL or ERROR from app code (a node from `docs/log-nodes.md`, a microflow), or anything that **repeats on every start** | Its own numbered item: effect on the people using the app, when it started, whether it is still happening |
| **One-off** | An ERROR seen once and not since the last restart | Grouped into one item |
| **Expected** | Known noise, below | One line, or leave it out |

When `conventions` is `"starter"`, every **Critical** from the app is a Problem: the starter logs
Critical only when a person must act (a failed scheduled job, queued batch, migration or start-up
step). Otherwise a Critical is reported as a warning to look at, unless the table makes it a Problem.

Expected noise on any Mendix Cloud app:
- `RuntimeWatchdog: terminating container, goodbye` — CRITICAL by level, but the normal shutdown
  at every redeploy. Count restarts from it; never call it a crash.
- `isClusterSlave setting is set, but does not have an effect` — start-up notice.
- `Connector: Only content type 'application/json' is allowed (found 'null')` — a bare HTTP
  probe of `/xas/`.

App-specific expected noise is listed in the workspace's `docs/environments.md` under
*Known log noise* (add a line there when Josh agrees a message is expected, with why).

A restart **not** preceded by `M2EE: Runtime shutdown requested`, an `OutOfMemoryError`, or more
than one start per deploy with no matching commit is a crash: always a Problem.

When a Problem points at a file in the workspace or checkout (a resource, a theme file, a Java
action), find it and name the cause in one or two sentences: the evidence, not a fix plan.

## 4. Report

Two numbered lists, nothing above or below:

**1. Findings** — first, per environment read: status, build, last restart and whether it came
up clean. Then the Problems, most serious first, each with its effect on the people using the
app, when it started and whether it is still happening. Then one item for the one-offs, one
line for the expected noise, and a line for anything not read (a refused call, a missing day).
Name the raw log folder's full path once.

**2. Next steps** — what is on Josh: a fix to take to Gate 1, a read to approve, a token to set,
or "Nothing blocking". Never start the fix.

Times are UTC; say so once.

## Checks

Report as **passed**, **failed** or **not run**: the token was found (not `NO-TOKEN`); the
status call answered; each requested day downloaded (no `LOG-ERR`). Any one failed is said in
the Findings' "not read" line.
