# App settings

Read this when a change touches App Settings: runtime options (time zones, OQL version, after-startup
flow), languages, run configurations, the client mode, or strict mode and the security level. Also
read it when the setup skill checks the starter's day-one settings.

## Mechanics: `ped_read_document` / `ped_update_document` on two singletons

There is no settings-specific tool and no Studio Pro skill file for settings on 11.15.0. Settings
live in two project-level singletons, read and written with no `documentName`:

- `Settings$ProjectSettings`: an array `settingsParts`, one element per part
  (`Settings$RuntimeSettings`, `Settings$LanguageSettings`, `Settings$ConfigurationSettings`,
  `Settings$WebUIProjectSettingsPart`, `Settings$WorkflowsProjectSettingsPart`, and others).
- `Security$ProjectSecurity`: security level, strict mode, roles, password policy, demo users.

Both are readable on 11.15.0 (confirmed 2026-10-22). Get the part's schema with `ped_get_schema`
(`kind: "element"`) before writing; the schema descriptions carry Mendix's own warnings.

**A missing property means "at its schema default", not "unset".** On the 11.15 test app the
runtime part shows no `scheduledEventTimeZoneCode`, which means it is `Etc/UTC`. Always compare a
read against the schema before reporting a value.

**Find the part by `$Type`, never by index.** Read `/` at depth 2, find the index of the part you
need, then write to `/settingsParts/<i>/<property>`.

## Writing a setting

```json
{"documentType":"Settings$ProjectSettings","operations":[
 {"path":"/settingsParts/3/scheduledEventTimeZoneCode",
  "operation":{"type":"set","value":"America/Chicago"}}]}
```

Then `ped_check_errors` with `documentType: "Settings$ProjectSettings"`. Settings writes work on
11.15.0: the time zones, the after-startup flow and the constant overrides were all set this way on
Ameristar Orion X. If a write is refused, park it and give Josh the exact App Settings change to
make by hand. Record the old value first: Ctrl+Z does not undo it.

## The settings the starter cares about

| Setting | Where | Starter value | Notes |
| --- | --- | --- | --- |
| Scheduled event time zone | Runtime part, `scheduledEventTimeZoneCode` (default `Etc/UTC`) | The business time zone (IANA, e.g. `America/Chicago`) | Without it, "Server" times and start-of-day tokens in scheduled events follow UTC on Mendix Cloud. Prove it once on a Cloud dev environment, then record each event's real local time in the environments doc. |
| Default time zone | Runtime part, `defaultTimeZoneCode` | The business time zone | Sets the time zone given to new users. |
| OQL version 2 | Runtime part, `useOQLVersion2` (schema default `false`) | `true` | Needed for view entities. Already `true` on the fresh 11.15 test app; check rather than assume. View entities' own access rules replace the source entities' rules, so the reviewer treats them as a security boundary. |
| Strict mode | `Security$ProjectSecurity`, `strictMode` (schema default `true`) | On | Needs the React client and the Production security level. Known breakages: JavaScript actions on the old client data API, File Uploader delete, Take picture, save or cancel buttons placed in a layout. |
| Security level | `Security$ProjectSecurity`, `securityLevel` (`CheckNothing`, `CheckFormsAndMicroflows`, `CheckEverything`; schema default `CheckNothing`) | `CheckEverything` (Production) | A fresh app read on 11.15 showed no value and demo users on; confirm in Studio Pro what level that really is before relying on the schema default. Setting the level is a security change: plan it, do not slip it in. |
| React client | Web UI part, `useOptimizedClient` (`Yes`, `No`, `MigrationMode`; default `Yes`) | `Yes` | Strict mode depends on it. |
| Languages | Language part, `defaultLanguageCode` and `languages` (`Settings$Language`: `code`, date/time formats) | The project's languages, default first | Every caption written over the connection needs a translation per language listed here. The test app has only `en_US`. |
| After-startup flow | Runtime part, `afterStartupMicroflow` | The Core start-up flow | Has a platform timeout (about 15 min on Cloud). Large backfills are queued from it in batches, never run inside it. |
| Theme module order | Web UI part, `themeModuleOrder` | The project's theme module last | Last wins in CSS specificity; see `styling.md`. Josh's step. On Ameristar Orion X the part showed no order after he set it, so check the order in the compiled CSS instead (`studio-pro-authoring/scripts/compile-theme.mjs`). |
| Hash algorithm | Runtime part, `hashAlgorithm` / `bcryptCost` | `BCrypt`, cost 12 (defaults) | Leave as is. |

## Run configurations and constants

`Settings$ConfigurationSettings` holds the named run configurations (`Default`, and any others).
Its schema says new configurations are added with an `add` on `configurations`, never created as a
document. The starter's rule stands regardless of tool: run configurations hold no real secrets, and
credential constants ship blank and are set (masked) in the Mendix Portal. Never write a password,
token or key into a configuration or a constant default over the connection.

### Constant overrides: two steps, one per call (seen on 11.15.0, Ameristar Orion X)

A run configuration's `constantValues` holds `Settings$ConstantValue` elements: `constant`
(qualified name) and `sharedOrPrivateValue` (`Settings$SharedValue` with `value`, or
`Settings$PrivateValue` for a value Josh types in).

- **The nested value is dropped on add.** A `ConstantValue` added with its `sharedOrPrivateValue`
  inside lands with the default (an empty shared value), and the call reports success. A password
  override meant to be private came out shared and empty. Add the override with `constant` only,
  re-read, then `set` `/settingsParts/<i>/configurations/<j>/constantValues/<k>/sharedOrPrivateValue`.
- **One override per call.** Several adds to `constantValues` in one call land reversed; add one,
  re-read, then the next.
- Read every override back: constant name, shared or private, and the shared value.

## What is not here

- Cloud environment settings, constants per environment and scheduled-event on/off states live in
  the Mendix Portal, not the model. The starter tracks them in its per-environment register.
- Password policy and user roles are in `Security$ProjectSecurity` but belong to the security
  chapter, not this one.
- Settings writes save themselves on 11.15, like every other connection write
  (`tested-limits.md`).
