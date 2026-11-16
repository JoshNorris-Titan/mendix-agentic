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

Wrapper and body are ordinary microflows and can be authored over the connection. **The
scheduled event itself cannot** (`ScheduledEvents$ScheduledEvent` is an unknown document type on
11.15.0, as on 11.12.2): creating one, pointing it at the wrapper and setting its time are manual
Studio Pro steps. In a setup run the first event is Sitting B2; a later event is a row in the
plan's manual steps with the event name, folder, microflow, schedule and time zone. Claude checks
it from disk with the suite's `studio-pro-authoring/scripts/read-unit.mjs` (the connection cannot read it).

## The first job: change-log prune

`Core.SCE_ChangeLog_Prune_Guarded` → `Core.SCE_ChangeLog_Prune`; details in `change-log.md`.
Scheduled event `ChangeLog_Prune`, daily at 04:00 `Server` (business zone).

## Gotchas

- **Enabled state lives in the Portal per environment, by event name.** The model's Enabled flag
  only applies when running from Studio Pro. A new deploy does not switch an event on; Titan
  Time's customer email job sat off in production for weeks. The register records the intended
  state per environment.
- **Renaming an event resets its enabled state** (tracked by name).
- **Schedule changes take effect on redeploy**, not on save.
- Every run writes a `System.ProcessedQueueTask` row; frequent events grow that table (Mendix
  documents its clean-up).
- A new event is Portal work in every environment. Before adding one, consider folding the work
  into an existing nightly job, and say so in the plan.

## The register

Every scheduled event, and every constant, has a row in the workspace's
`docs/environment-register.md` with its intended state per environment and its fire time. The
Gate 4 reviewer flags a new event or constant without a row. The template and its column rules
belong to `new-mendix-project` step 9; the release runbook compares the file with the Portal.
