# Validation flows, save and delete flows, and batching

Read this when a change validates input, saves or deletes data from a page, or touches many
rows at once (scheduled jobs, migrations, backfills, imports). Mechanics: read Studio Pro's
`validation-microflow` skill (`read_file /skills/validation-microflow/SKILL.md`) for the
split / feedback / merge structure and its layout, and `microflow-common/references/best-practices.md`
for the loop rules. This chapter holds the starter's rules and where that skill is wrong for
the starter.

## VAL_ flows are the only validation

The starter has no entity validation rules, except one: a business key on an entity that leaves
the app may have a unique rule, because only the database can guarantee uniqueness. Everything
else lives in a `VAL_` flow.

- Name `VAL_<Entity>_<Purpose>`, for example `VAL_Order_Save`. Parameter: the object. Returns
  Boolean. Place it in the entity's numbered folder under `Flows`.
- Follow the skill's structure: create `IsValid = true`, one split per check, Validation
  Feedback with its member set, then `IsValid = false`, merge back on the happy path. Every
  check runs; no early return.
- Keep the skill's email, URL and start/end-date checks.

Where the skill is wrong for the starter:

- Its step "read the entity's validation rules" finds nothing here. The `VAL_` flow **is** the
  rule set, so every required field gets an explicit check, read from the plan or the ticket.
- It says numbers cannot be empty and leaves "required" to the domain model's Required rule.
  The starter has no Required rules and no defaults, so a required number gets an explicit
  `!= empty` check plus any range check. (Whether a number with a blank default starts empty
  or at 0 is unconfirmed on 11.15; re-check before relying on the `!= empty` check alone.)
- It names `BCO_<Entity>_Validate` for before-commit validation. The starter has no event
  handlers and no `BCO_`. The `ACT_` (or the import, API or seed flow) calls the `VAL_`.
- Its "unique: retrieve the first object with the same value" check is allowed for a friendly
  message, but the unique rule on the business key is the guarantee.
- Validation Feedback only works on objects. To validate a plain value, use a non-persistent
  helper object or a Show Message.

## Save, delete and cancel go through ACT_ flows

Pages never use the default Save or Delete buttons; they call an `ACT_` flow so validation
always runs. `ACT_` and `DS_` hold no business logic (Studio Pro's `folder-structure` skill
agrees): they call `VAL_` and `SUB_` flows, then commit, close or show a page.

| Flow | Does |
|---|---|
| `ACT_<Entity>_New` | creates the object, sets every starting value (no defaults), shows the edit page |
| `ACT_<Entity>_Save` | calls `VAL_<Entity>_Save`; if valid, calls any `SUB_` that recalculates stored values, commits once, closes the page; returns Boolean |
| `ACT_<Entity>_Delete` | deletes dependents explicitly (association delete behaviour is a deliberate choice, not a side effect), then the object |
| `ACT_<Entity>_Cancel` | rolls back the object, closes the page |
| `DS_<Entity>_<Purpose>` | returns a bounded page of rows (offset/limit); a separate count flow for the pager |

Other write paths (published APIs, imports, seed data) call the same `VAL_` and `SUB_` flows.
A new attribute on an entity that already has rows ships with a backfill migration, batched as
below.

## Batching bulk work

Anything that touches a growing table (scheduled jobs, migrations, backfills, imports) works in
batches.

- 500 to 1,000 rows per batch. Each batch commits **once**, as a list, after the loop, in its
  own transaction.
- Never commit, retrieve, delete or call out inside a loop (`microflow-common` enforces the
  same). Collect changed or new objects into a list inside the loop; commit or delete the list
  after it.
- Run each batch through a **task queue** so it gets its own transaction. The Call Microflow
  and Call Java Action actions carry `queueSettings` (a `Queues$Queue` reference plus optional
  retry). Make and change the queue, and put a call on it, with the `autonomous` skill's
  `jobs.mjs` (`queue-new`, `queue-set`, `queue-use`, `queue-off`; `reference/tools.md`); a new
  flow built with `mf-build.mjs` takes `queue` and `retry` on its call step.
- One shape that avoids a retrieve inside a loop: `SCE_Order_Archive` queues
  `SUB_Order_ArchiveBatch`; that `SUB_` retrieves one batch (limit 500, a constraint that only
  matches unprocessed rows, so no offset), changes them in memory, commits the list once, and
  queues itself again if the batch was full.
- Do not page with an offset over rows the batch itself changes: processed rows drop out of the
  constraint and the offset skips the rest.
- Large backfills are queued from `ASU_` (after startup), never run inside it.
- Log a progress line per batch at `Info`, with a node from the project's list.
