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
## Model
- Modules: Main (the business), Core (platform), the theme module. Marketplace modules are never
  edited; a needed change goes in the patch register.
- Folders are `<n>. <Name>` with Flows / Pages / Popups. Main: 100–400 one per role, 500–800 one
  per business object. Core: 900 Administrator, 901 Account, 903 Password, 993 Change Log,
  994 Migrations, 995 Unit Tests, 996 Test Utilities, 997 Scheduled Events, 998 Configuration.
  Numbers are recorded in docs/model-structure.md. Every create sends its folderPath; no empty
  folders, no placeholder documents.
- Naming and placement: the plugin's rules/naming.json. A hook refuses a flow, enumeration,
  constant or boolean-attribute name that breaks it; the reviewer checks the rest.
- No attribute defaults, entity validation rules (except a business key's unique and required),
  event handlers or calculated attributes. Data changes go through ACT_ flows.
- Each list screen has an <Object>Selection holder and each dashboard a <Role>Helper; tables page
  through a DS_ flow.
- Every tunable value is a CONST_ in Core 998. Secrets ship blank and are set in the Portal.
- Explanations live in each element's Documentation. Stored entities state their expected size;
  past ~10k rows they get indexes on what they are filtered and sorted by.
- A business key only on entities whose rows leave the app.
- Pages use their own module's data, except Core's account and configuration entities.
- Unit tests live in Core 995 and may call Main's flows; otherwise Core never depends on Main.

## Security
- Production level, strict mode on (checked, never set), demo users and guest access off, MxAdmin
  renamed, passwords length 15 with no character-mix rules.
- One module role per user role; Administrator has no Main role.
- Every access rule: row constraint, no create or delete, defaultMemberAccessRights "None" sent
  explicitly, attribute-level rights; status attributes and the change log read-only. Add rules
  with their own add, then read them back.
- Flows called from a page have their roles; sub-flows have none.
- Accounts: Core.Account (email is the identifier) with profile data on Core.AccountProfile; data
  links to Core.Account; password handling only in Core 903.
- docs/security.md lists the roles and every accepted exception.
<!-- /section: model -->

<!-- section: gates (scaffold-gates) -->
## How work runs

Every request that changes something enters at Gate 1. Don't skip a gate, merge two, or start the
next one "while waiting". Josh can opt out ("skip gates", "just do it", or naming a gate) and
then work starts there. Questions stop at Gate 1: if nothing needs changing, the explanation is
the answer.

| Gate | What happens | Stop? | Skill |
|---|---|---|---|
| 1 Understand | Say back what will change, plain language, no technical terms | Yes | `/gate-1` |
| 2 Plan | Plan file in `work/plans/`: requirements, documents, decisions, checks, review level; risky changes critiqued first | Yes | `mendix-starter:gate-2-plan` |
| 3 Mirror | Build it in the UI mirror (once the mirror exists; skipped when nothing to show) | Yes | (mirror step) |
| 4 Build | Build in the app; decision report; speak only when blocked | No | `mendix-starter:gate-4-build` |
| 5 Review | Fresh reviewers check the build against the plan | No | `mendix-starter:gate-5-review` |
| 6 Prove | Error check, unit tests, each changed screen as each role, with evidence | No | `mendix-starter:gate-6-verify` |
| 7 Summary | Ticket summary, reconciled; one process lesson; posted only as approved | Yes | `mendix-starter:gate-7-summary` |

- Screen questions at Gate 2: `/design-options` puts 3–5 designs on one local page; the pick goes
  in the decision log.
- A change with no model document skips Gates 4–5 rather than scaling them down.
- While building, write to Josh only as `# Questions` (blocked on his decision), `# Next Steps`
  (blocked on anything else) or one finished line.
- Parking mid-ticket: `mendix-starter:handoff` writes the plan's Status; a new session resumes
  from it.
- **Subagents** never launch subagents (switched off by setting). Reviewers are read-only;
  implementers write only the documents their segment owns and finish on a clean error check.
  A handoff describes the job; the standing rules are in each agent's definition.
<!-- /section: gates -->

## Working style

- **Quiet mode is the default.** No running commentary while working; finish with what changed
  and the next steps. Gate deliverables still go out in full.
- **One piece of work per session, usually.** A batch of small untracked tasks can share a
  session; suggest a fresh one when the subject changes. After two failed corrections, restart
  with what was learned.
