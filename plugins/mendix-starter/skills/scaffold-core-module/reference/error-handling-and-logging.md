# Error handling and logging

Read this when a flow calls anything that can fail outside the app, when you add a log line, or
when you pick a log level. The mechanics of setting a handler over the connection are in
`studio-pro-authoring/reference/expressions-and-errors.md` → *Error handling convention*; this
file is the project-wide rule the reviewer checks against.

## Where a custom error handler is required

| Call | Handler |
|---|---|
| REST, web service, external action, Java action | Always. `Custom` (rolls back) or `CustomWithoutRollBack` (keeps work already done, such as an audit row). |
| A call from a start-up flow (`ASU_`) | Always `Custom`; error path logs Critical and **continues** so the app still boots. |
| The body call in a `_Guarded` wrapper | Always `Custom`; error path logs Critical and ends in an **error end event**. |
| Anything else | None; the default (`Rollback`) is right. |

- **Never `Continue`.** It hides the failure and carries on as if the call had worked.
- The error path **logs, then ends**: Log Message, then an error end event (re-raise) or an end
  event returning a failure value the caller checks. Nothing else on that path.
- **Never put an assertion or other logic you need to see inside an error handler**; it can be
  swallowed.
- A rolled-back object is not committed again on the error path.

## The log line

- `includeLatestStackTrace: true` on every error-path log.
- The message names what failed and what did **not** happen, then `$latestError/Message`:
  `'Order sync failed; no orders were sent. ' + $latestError/Message`.
- `node` is a quoted string from the project's fixed list (`docs/log-nodes.md`), and every node
  starts with its module name: `'Core.Scheduled'`, `'Main.OrderSync'`. A new node is added to the
  list in the same change.
- Never log a token, password, email body or personal detail beyond a user's id.

## Levels

| Level | Use for | Who sees it |
|---|---|---|
| **Critical** | Needs a person now: a scheduled job or queued batch failed, a migration failed, start-up could not finish a step. | Mendix Cloud alerts (once recipients are set per environment); `check-logs` reports it as a Problem. |
| **Error** | One request or one user's action failed and the user was told; an outside call failed and will be retried. | `check-logs`. |
| **Warning** | Unexpected but handled, and worth a look if it repeats: a guard refused, input rejected for a reason that suggests misuse. | `check-logs`, grouped. |
| **Info** | One line per job run, migration, batch or start-up, with counts. Never per row. | Read when investigating. |
| **Debug** | Skips and detail: a migration already applied, a batch with nothing to do. | Off in Cloud by default. |

Cloud alerting fires on **Critical** (plus app-down and the health check), nothing else; so a
failure that must reach a person is Critical, and nothing routine is.

## Starter log nodes

`Core.Startup`, `Core.Migration`, `Core.Scheduled`, `Core.ChangeLog`, `Core.TestData`,
`Main.Migration`, `Main.Scheduled`. Projects add `<Module>.<Area>` nodes as they need them, in
`docs/log-nodes.md`.
