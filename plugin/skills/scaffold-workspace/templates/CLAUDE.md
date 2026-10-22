# {{NAME}}

{{ONE_LINE_PURPOSE}}

This file is the root manual. Keep it under 200 lines: rules that are true in every session,
nothing step-by-step. Procedures live in skills; history lives in git. Later setup skills add
their own sections between the markers below; edit inside a section, never move the markers.

## Where things are

- `{{CHECKOUT}}/`: the Mendix app ({{MPR}}), always on main. Its own git repo; Josh commits it
  from Studio Pro.
- `mirror/`: the UI mirror (its own repo), once set up.
- `docs/`: decisions and reference that outlive a ticket.
- `.claude/mendix-project.json`: project facts the hooks read.

Every session starts here, in the workspace root.

## Golden rules

1. **Never commit, push or otherwise change git in the Mendix checkout.** Josh commits from
   Studio Pro; a CLI commit loses metadata and can break Mendix Cloud deploys. *Enforced by the
   git guard.* Any other git change asks first; the workspace backs itself up at the end of
   each turn.
2. **Claude never saves and never runs.** No Ctrl+S, no F5, no faking a save by writing the
   model file. A finished change is live in Studio Pro and unsaved; Josh is the save.
3. **Every model write ends with `ped_check_errors` on the documents written.** *Enforced: the
   turn cannot end while a written document is unchecked.*
4. **Disk is stale until Josh saves.** Anything read from the checkout on disk reflects the last
   save, not the live model. Say which you used.
5. **A timeout is not a failure.** A write that times out can still land: re-read the document
   and classify, never re-send blindly.
6. **Undo does not undo a connection write.** A restore point of the last saved state is taken
   before every write (`.claude/state/checkpoints.log`); reverting one is Josh's step, with
   Studio Pro closed.

<!-- section: authoring (studio-pro-authoring) -->
## Changing the app

Before the first Studio Pro write of a session, read the `mendix-starter:studio-pro-authoring`
skill (front page only), then the one chapter for the change in hand. Studio Pro serves its own
skills over the connection (`read_file /skills/<name>/SKILL.md`); the starter chapters say where
this project differs from them.
<!-- /section: authoring -->

<!-- section: model (scaffold-model-structure, scaffold-security, scaffold-core-module) -->
<!-- /section: model -->

<!-- section: gates (scaffold-gates) -->
<!-- /section: gates -->

## Working style

- **Quiet mode is the default.** No running commentary while working; finish with what changed
  and the next steps. Gate deliverables still go out in full.
- **One piece of work per session, usually.** A batch of small untracked tasks can share a
  session; suggest a fresh one when the subject changes. After two failed corrections, restart
  with what was learned.
