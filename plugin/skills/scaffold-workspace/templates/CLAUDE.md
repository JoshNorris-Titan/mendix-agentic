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
2. **Changes save themselves; Claude never commits.** On Studio Pro 11.15 every connection
   write is on disk at once. Commit and push through Studio Pro are blocked; a finished change
   is saved and uncommitted, and Josh reviews and commits it. Claude may run and stop the app
   (`allowRunApp` in `.claude/mendix-project.json`). Model files are never edited directly.
3. **Every model write ends with `ped_check_errors` on the documents written.** *Enforced: the
   turn cannot end while a written document is unchecked.*
4. **Read the live model, not the files.** On 11.15 disk matches the model after each write, but
   the connection is still the source of truth; on older Studio Pro versions disk reflects the
   last save. Say which you used.
5. **A timeout is not a failure.** A write that times out can still land: re-read the document
   and classify, never re-send blindly.
6. **Undo does not undo a connection write.** A restore point of the checkout is taken before
   every write (`.claude/state/checkpoints.log`); reverting one is Josh's step, with Studio Pro
   closed.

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
