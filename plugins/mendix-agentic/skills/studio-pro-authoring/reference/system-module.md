# The System module

Read this when a change links to users, stores files or images, uses sessions, task queues or
scheduled events, or you are tempted to change something in `System`. There is no Studio Pro
skill for it. `System` is built in, read-only over MCP (`list_modules` shows `writable: false`),
and its domain model cannot be read like a user module. Refer to its entities by qualified name.

## What it offers

| Entity | Use it for | Notes |
|---|---|---|
| `System.User` | The signed-in person; generalized by Core's Account | `Name`, `Password` (hashed), `LastLogin`, `Blocked`, `Active`, `FailedLogins`, `WebServiceUser`, `IsAnonymous`; `User_UserRoles`, `User_Language`, `User_TimeZone` |
| `System.UserRole` | The app's user roles at runtime | `Name`, `Description`; `[%UserRole_<Name>%]` token |
| `System.FileDocument` | Base for every stored file | `Name`, `Size`, `HasContents`, `Contents`, `DeleteAfterDownload` |
| `System.Image` | Base for stored images (generalizes FileDocument) | thumbnails, `EnableCaching` |
| `System.Session` | Active sessions | read-only use; never build logic on it |
| `System.Language`, `System.TimeZone` | User language and time zone | reference data |
| `System.QueuedTask`, `System.ProcessedQueueTask` | Task queue state | for batch jobs (one transaction per batch) |
| `System.ScheduledEventInformation` | Scheduled event runs | monitoring only |
| `System.HttpRequest`, `System.HttpResponse`, `System.HttpHeader` | Non-persistent; REST calls and published operations | see `integrations.md` |
| `System.Error` | Non-persistent; the `$latestError` in error handlers | |
| `System.Paging` | Non-persistent paging helper | |
| `System.Workflow*` | Workflow engine data | only if the app uses workflows |

System members every root entity can switch on (`systemAttributes` / `NoGeneralization`):
`owner`, `changedBy` (both to `System.User`), `createdDate`, `changedDate`. Add them only when
the plan asks; the general ChangeLog in Core covers status history.

## How the starter uses it

- **Users.** Core holds one minimal Account entity that generalizes `System.User`: email as the
  identifier and sign-in fields only; profile data lives on `Core.AccountProfile` with its own
  access rules (`scaffold-security`). All app data associates to
  `Core.Account`, never to `System.User` directly, so SSO can be added later. Password handling
  stays in Core's flows.
- **Files.** Each kind of file gets its own entity in its own module that generalizes
  `System.FileDocument` (or `System.Image`), for example `Main.OrderAttachment`, associated to
  its owner. Access rules go on that specialization, row-constrained through the owner.
- **Current user in XPath.** `'[%CurrentUser%]'` is the `System.User`; it matches an association
  to `Core.Account` because Account is a User.

## Never

- Never try to write `System`: no new attributes, associations, rules or event handlers on its
  entities. Every write is refused, and the urge usually means a specialization is missing.
- Never generalize `System.User` a second time. One Account entity, in Core.
- Never associate app data straight to `System.FileDocument` or `System.Image`. Specialize.
- Never give a module role access to `System.FileDocument` itself as a shortcut for a screen.
  File access is set in project security (`fileDocumentAccess`, `imageAccess`) and on the
  specialization; keep both row-constrained.
- Never read or show `Password`, session IDs or token values, and never copy them into app
  entities.
- Never use `System.Session` or `LastLogin` for business logic or audit; write to the ChangeLog.
- Never store secrets (API keys, passwords for other systems) in any entity; they live in
  constants set in the Portal (`integrations.md`).

## Traps

- `System.User.Name` is the login name. In the starter it equals the email; set both in the
  same flow.
- Deleting an Account deletes the User row; association delete behaviour to the Account is a
  deliberate choice like any other (`domain-model.md`).
- A FileDocument specialization's `Contents` is binary; a page reaches it only through a file
  widget and only if the role has the right on `Contents`.
