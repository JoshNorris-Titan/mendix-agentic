# AOX-1176 — Add a build label constant

**Status:** Gate 2, awaiting approval on the review page · **Updated:** 2026-12-09

## What Josh approved at Gate 1

Task, not a bug. The app gains one stored setting that holds a short label for the build, set to
"11.17 hands-off proof". Nothing reads it yet, so nobody using the app sees any difference: no
screen, step, role or access changes. It sits with the app's other settings, so it can be shown or
changed per environment later.

Gate 1 page: none (hands-off run; Gates 1 and 2 are approved together on the review page)
Auto-approve: no

## Requirements

1. A new constant `Core.CONST_BuildLabel` exists in Core's `998. Configuration` folder, beside the
   other ten `CONST_` constants.
2. Its type is String and its default value is `11.17 hands-off proof`.
3. Exposed to client: no. Excluded: no.
4. Its Documentation says what it is (a label naming the build; not a secret; nothing reads it
   yet), in the style of the existing constants.
5. Nothing else in the model changes: no page, flow, role, access rule or security setting.
6. The error check is clean for the whole app, and the app starts.

No screen changes, so there is nothing a user sees.

## Out of scope

- Using the constant anywhere (a page, a flow, the About text).
- The empty `905. Navigation` folder (with an empty `Pages` subfolder) that Core still has, against
  this project's "No Core 905" rule. Seen while investigating; not this ticket's change.
- Creating `docs/environment-register.md` (see Decision log).

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| CONST_BuildLabel (folder `998. Configuration`) | Core | constant | new |

## Security changes for Josh's approval

None. No access rule, role or security setting changes, and the constant is not exposed to the
client.

## Approach

Read-only investigation over the connection (live model): Core has a `998. Configuration` folder
holding ten constants (`CONST_IsTestEnv`, `CONST_ProductionUrl`, `CONST_BatchSize`, …), each with a
written Documentation, `exposedToClient` false, `excluded` false; `CONST_BuildLabel` does not exist
yet. Gate 3 creates the one constant there with a single `create` of `Constants$Constant`, String
type, the default value above, then runs the error check on it and on the whole app. No restore
point concerns beyond the standard one before the write.

## Decision log

- **Decision:** No row is added to an environment register.
  **Why:** The house style asks for a row in `docs/environment-register.md` for every constant,
  but this workspace has no `docs/` folder and no register at all (checked on disk, workspace and
  checkout); the ten existing constants have none either. Starting the register for one harmless
  constant would be a half-made document outside the ticket's scope.
  **Alternatives:** Create `docs/environment-register.md` with just this row; create it with all
  eleven constants.
  **Reversibility:** Fully; the register can be added later in its own ticket. Listed as a gap in
  the summary, with a recommended follow-up ticket: create the register with all eleven constants,
  and cover the self-hosted deploy script if the label should differ per environment. The other
  documents this project's CLAUDE.md names, `docs/security.md` and `docs/environments.md`, are
  missing too, and its "the app is in `main/`" line is out of date (the checkout is `ameristar/`);
  the summary says so for the same follow-up.
- **Decision:** The Documentation text is written by the run, not taken from the ticket.
  **Why:** The ticket gives no wording; every existing constant has one, and the house style says
  explanations live in Documentation.
  **Alternatives:** Leave it blank.
  **Reversibility:** A one-field edit.

## How we'll know it worked

- **Claude checks:** error check clean on `Core.CONST_BuildLabel` and on the whole app; a read-back
  of the constant shows the name, folder, String type, default `11.17 hands-off proof`,
  exposed-to-client false, excluded false, and a Documentation that is not empty and says it is not
  a secret and nothing reads it yet; the change set holds only that one new document.
- **Claude runs:** the app starts once locally (Gate 5's whole-app error check); the unit tests
  through the remote API, all passing as before. No new unit test: there is no logic to test.
  No changed screens; home is checked for each role as Gate 5 asks.
- **Needs Josh:** nothing.
- **Demo:** none: nothing a user sees changes.

## Review

**Tier:** risk surface — a constant is on the risk-surface list, though this one is new, unused and
not exposed to the client.
**Level:** 4 — the tier's floor; angles: (1) placement and naming against the house style,
(2) client exposure and anything that could leak, (3) scope: nothing else in the change set.
**Plan critique:** done (findings below)

### Plan critique

A fresh `plan-critic` agent read this plan; no blocking issues.

1. *Low:* the read-back missed Requirements 3 and 4 (excluded, Documentation). **Accepted and
   changed:** both are now in "Claude checks".
2. *Low:* "Plan critique: done" was written before the critique ran. **Accepted:** this section now
   holds its findings.
3. *Low:* the missing register is recorded only in the summary; `docs/security.md` and
   `docs/environments.md` are missing too; CLAUDE.md's `main/` path is out of date. **Accepted in
   part:** the Decision log now names all of it and a recommended follow-up ticket. Not fixed in
   this ticket (outside its scope, and the project's rules file isn't the run's to edit).
4. *Informational:* nothing tells the self-hosted deploy about the setting. **Accepted:** folded
   into the follow-up in the Decision log; harmless now.

The critic couldn't read constants with its tools, so the existing constants' settings rest on this
run's own live read (Approach).

## Segments

None: one document.

## Status

Gate 2, awaiting approval on the review page. Investigation done; plan written. Next: Josh's
approval, then Phase C (Gate 3 build).

## Approvals

- **plan** approved 2026-12-10T03:33:50.564Z on the review page · sha256 `7433c01f6c7b831a` · browser: SPB-076 proof run (orchestrator, pre-approved by Josh)
