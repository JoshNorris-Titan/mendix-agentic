# Scheduled jobs: time zone, guarded wrappers, the register

Read this when adding or changing a scheduled event, a queued batch job, or anything that runs
with no user watching; and when a job's timing looks wrong. Taken from Titan Time's
`docs/reference/SCHEDULED-EVENTS.md`, with its time-zone advice corrected.

## Time zone

Mendix Cloud servers run in UTC. Without a setting, a scheduled event set to `Server` fires on
UTC, and date tokens (`[%BeginOfCurrentDay%]` and the rest) resolve in UTC inside it. Titan Time
believed no setting fixed this; one does: **App Settings → Runtime → Scheduled event time zone**
(`Settings$RuntimeSettings.scheduledEventTimeZoneCode`, default `Etc/UTC`).

- The starter sets it to the business zone on day one (`app-settings.md` for the write). Events
  are created with time zone `Server`, so their times are business-zone times.
- **Prove it once** on a Cloud test environment: a job that logs `[%BeginOfCurrentDay%]` and the
  current time; read the log with `check-logs`. Until that is done, every register row's fire
  time is marked "(unproven on Cloud)".
- **Daylight saving.** Business-zone times move with the clocks, so a 02:00 event can be skipped
  or doubled on change nights in zones with DST at 02:00. Schedule jobs outside 01:00–03:00, or
  make them idempotent (all starter jobs are). The prune job is at 04:00 for this reason.
- Moving an event's time is only safe while its date logic still means the same day; anything
  that works out "this month" or "yesterday" is checked before it is moved.

## The guarded wrapper

A job that throws rolls back and, without a wrapper, leaves **no log line**: a completion count
proves a run finished, never that it failed. Mendix Cloud alerts fire on Critical, app-down and
the health check, nothing else.

Every scheduled event points at a thin wrapper, never at the job:

| Document | Shape |
|---|---|
| `<Module>.SCE_<Job>_Guarded` | Start → Call `SCE_<Job>` (`errorHandlingType: Custom`) → End. Error path → Log **Critical** on `<Module>.Scheduled`, `includeLatestStackTrace: true`, message `'<Job> failed; nothing was <what the job does>. ' + $latestError/Message` → **Error end event**. |
| `<Module>.SCE_<Job>` | The work. Ends with one Info line on `<Module>.Scheduled` with its counts. |

- One Custom handler around the whole body catches anything thrown anywhere inside it; handlers
  scattered on the body's own activities would not.
- The message says what did **not** happen, because the rollback means the run's work is gone.
- No logic in the wrapper. Anything belonging to the job goes in the body.
- The same wrapper shape guards every queued batch (`SUB_<Thing>_Batch_Guarded`), because a task
  queue failure is otherwise only an Error line from the queue.
- Bulk jobs follow the batching rules: the body queues `SUB_<Thing>_Batch_Guarded` on
  `Core.BatchQueue`, one batch per transaction, 500–1,000 rows (`@Core.CONST_BatchSize`).

Wrapper and body are ordinary microflows and are authored over the connection. The connection
has no tool for the scheduled event itself, so Claude creates it with the suite's `jobs.mjs`, which
writes through Studio Pro's model service (*Creating the event*, below). No scheduled event is a
Studio Pro step for Josh any more.

## Creating the event

From the workspace root, after the wrapper exists (it must take no parameters):

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/jobs.mjs event-new Core.ChangeLog_Prune Core.SCE_ChangeLog_Prune_Guarded --daily 04:00 --doc "Prunes Core.ChangeLog past CONST_ChangeLogRetentionDays."
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/restructure.mjs plan move Core.ChangeLog_Prune --to "Core/997. Scheduled Events" --out work/move-changelog-prune.json
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/restructure.mjs apply --plan work/move-changelog-prune.json
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/jobs.mjs show event Core.ChangeLog_Prune
```

- `event-new` writes the event at the module's root, **disabled**, on time zone `Server` (the app's
  scheduled-event time zone, so 04:00 is business time), and reads it back; a mismatch fails.
  The move puts it in `997. Scheduled Events`; `show event` prints its `"folder"` (from the `.mpr` on
  disk). Every schedule kind and flag: the suite's
  `autonomous/reference/tools.md` → *Scheduled events*.
- **Find before create.** `event-new` refuses a name that is already there; on a resumed run,
  `show event` first, and only create what is missing.
- **What it needs.** Both scripts write through Studio Pro's model service: the app must have been
  opened through the suite (`open-studio-pro`, with the workspace's `autonomous.app` and
  `autonomous.modelPort` set) and model writes must be approved (the suite's
  `autonomous/reference/tools.md`). A setup run has both from its workspace step (SPB-097): the
  `autonomous` block (`setup.mjs`), Studio Pro reopened once with the service (`revive.mjs
  --model-service`) and setup's own approval (`setup-approval.mjs start`); a ticket has its own
  approval (the design's too when a screen changes) and its plan. When either is missing the script says so and writes nothing.
  Then park the event as a row with its exact shape (name, folder, microflow, schedule, time zone
  `Server`, disabled) under Sitting B6 in `work/handoff.md` in a setup run (under the plan's manual
  steps when it is a ticket's), and say in the report that the model service was not available; the
  final pass re-runs the commands above if it is by then.
- Proven on Studio Pro 11.12.6 with `mx check` after every step (SPB-054,
  `planning/tools/prove-starter-events.mjs` in the mendix-agentic repository); the commands
  themselves on 11.12.2, 11.12.6 and 11.15.0 (SPB-052, SPB-055).

A later event is created the same way, in the change that needs it, with its row in the register.

## The first job: change-log prune

`Core.SCE_ChangeLog_Prune_Guarded` → `Core.SCE_ChangeLog_Prune`; details in `change-log.md`.
Scheduled event `ChangeLog_Prune`, daily at 04:00 `Server` (business zone).

## Gotchas

- **Enabled state lives in the Portal per environment, by event name.** The model's Enabled flag
  only applies when running from Studio Pro. The starter's events stay **disabled in the model**,
  so a local run never prunes or sends email on its own (decided for SPB-054: the old manual step
  said "enabled", but nothing local needs the job running, and `SendQueuedEmails` enabled
  locally would send real mail from a developer's machine). To try a job locally, switch it on
  for that session with `jobs.mjs event-set <Module.Event> --enabled true`, and off again after.
  A new deploy does not switch an event on; Titan Time's customer email job sat off in production
  for weeks. The register records the intended state per environment.
- **Renaming an event resets its enabled state** (tracked by name).
- **Schedule changes take effect on redeploy**, not on save.
- Every run writes a `System.ProcessedQueueTask` row; frequent events grow that table (Mendix
  documents its clean-up).
- A new event is Portal work in every environment. Before adding one, consider folding the work
  into an existing nightly job, and say so in the plan.

## The register

Every scheduled event, and every constant, has a row in the workspace's
`docs/environment-register.md` with its intended state per environment and its fire time.
The Code Reviewer flags a new event or constant without a row. The template and its column rules
belong to `new-mendix-project` step 9; the release runbook compares the file with the Portal.
