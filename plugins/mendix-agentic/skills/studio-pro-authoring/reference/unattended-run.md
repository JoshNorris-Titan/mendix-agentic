# Unattended runs

How to write over the connection when nobody is watching: `new-mendix-project`, and any batch
of writes Josh has kicked off and walked away from. The front page's rules still hold; this
chapter changes three of them (one fix attempt, stopping on errors, asking) and adds the habits
that kept the Ameristar Orion X run (11.15.0) from going wrong.

## Write shapes that land the first time

- **One add per array per call.** Several adds to the same array in one call land reversed,
  and a `$id(...)` in that call resolves against the reversed array (associations were wired
  to the wrong entities this way). Add one, read it back, then reference it.
- **Two steps for nested values.** Set the shell first, then each nested part at its own path:
  a log action's template arguments after the action is set; a retrieve's `range` and
  `sortItemList` after the retrieve; a constant override's value after the `ConstantValue`
  exists. Sent nested, they are dropped or refused.
- **At most 4 documents per create.** Larger batches time out and land anyway.
- **Microflows from a spec.** `scripts/mf-build.mjs` turns a short spec into the outline create
  and the follow-up set operations, already split as above. Hand-written payloads are for
  shapes it does not cover.

## Checking, and a stale checker

- After the last write to each document, `ped_check_errors` on that document, as always.
- **Stale checker.** On 11.15.0 the checker sometimes freezes: an error listing comes back with
  the same `Check ID: N` as before although the model was written since, with old errors (and
  clean results can be old too). The after-tool hook flags it. Re-read the document and check
  once more. If the ID repeats again, park the document and move on; it usually clears when
  Studio Pro idles or a dialog closes, and the final pass re-checks it.
- `scripts/check-all.mjs --docs A,B,C` checks a list at once and marks stale results.

## Retry budget, then park

The front page's "one fix attempt, then stop" is for a session with Josh at the keyboard. In an
unattended run:

1. A write that fails or leaves errors gets **two** more attempts, each after re-reading the
   document and the schema.
2. Then it is **parked**: `scripts/park.mjs <Module.Document> --reason "<what clears it>"`, and a
   row goes into `work/handoff.md` (when Josh must act) or the step's row in `work/setup.md` (when
   Claude is waiting on something). The stop hook does not block on a parked document; it tells
   Josh once.
3. Carry on with everything that does not depend on it. Stop early only when every remaining
   step depends on parked items.
4. The final pass re-checks every parked document (`park.mjs --list`). A clean check clears it.

Never park to hide an error you have not tried to fix, and never park a document to end a turn
when Josh is present and could act.

## What the connection cannot do

Each of these is a Studio Pro step for Josh, batched into Sitting A or B
(the mendix-starter plugin's `new-mendix-project/reference/manual-steps.md`, for a new app), never discovered mid-step:

| Cannot (11.15.0) | Where it goes | How Claude checks it |
|---|---|---|
| Create or change a Java action (read works; a connection with `compile_java`, 11.16.0 and later, makes it) | Sitting A | `ped_read_document` |
| Create a layout, snippet, nanoflow or JavaScript action (11.17 makes all but nanoflows, 11.18 those too) | Sitting A | `scripts/read-unit.mjs` |
| Rename a user role | Sitting A (delete the template role) | Project Security read |
| Delete or move a module | Sitting A / B | `list_modules` |
| Update security, Update all widgets | Sitting B, only if flagged | whole-app check |
| Type a private value | Sitting B | the feature that uses it works |

## Running the app

Claude runs it, never Josh: `scripts/app-run.mjs --mcp-port <p> --restart --wait login`. It
confirms a fresh build, retries a run that silently did not start, finds the real port (Studio
Pro moves to 8081 when 8080 is taken) and writes it to `.claude/state/app-url`, which
`run-unit-tests.mjs` reads. `/app-logs/app.log` over the connection was empty in one 11.15.0 run and readable in another (SPB-030), and
doesn't exist on 11.12.2, so do
not wait on it.

## Files and git

Write scripts, payloads and test files with the Write tool, not a shell heredoc. The git commands that throw
away uncommitted work (`git reset`, `checkout`, `restore`, `clean`, `stash`, `switch`) wait for a
plain yes from Josh, for that one command (`hooks/guard-discard.mjs`). A hands-off run and a subagent can't get one, so there
they are refused. An unattended run never needs them, and a refusal there stops the run.

## Timeouts

Unchanged and still the most important rule: a write that times out can still land. Re-read and
classify before anything else.
