# {{NAME}}: environment register

Every constant and every scheduled event, with what it should be in each environment. On Mendix
Cloud the Portal value wins over the model, and a deploy never switches a scheduled event on, so
this file is the only place the intended state is written down. Update it in the same change
that adds or renames a constant or event; the Gate 5 reviewer flags one without a row.

Environments: `Local` (Studio Pro run configuration `Default`), then one column per Cloud
environment as named in the Portal. Add a column when an environment is created.

## Constants

"default" means the model's default applies (no Portal value). "secret" means a value is set in
the Portal and masked there; this file never holds it.

| Constant | Type | Purpose | Local | Test | Acceptance | Production |
|---|---|---|---|---|---|---|
| `Core.CONST_IsTestEnv` | Boolean | Test switch: seed/reset, test-proof endpoint | `True` | `False` | `False` | `False` (never on) |
| `Core.CONST_ProductionUrl` | String | Seed/reset refuse on this URL | default | default | default | default |
| `Core.CONST_ChangeLogRetentionDays` | Integer | Change-log prune age | default ({{RETENTION}}) | default | default | default |
| `Core.CONST_BatchSize` | Integer | Rows per batch | default (500) | default | default | default |
| `Core.CONST_TestAccountPassword` | String | Seeded test accounts | private value | not set | not set | not set (never) |
| `UnitTesting.Enabled` | Boolean | Unit Testing module runs | `True` | `False` | `False` | `False` (never on) |
| `UnitTesting.FindJUnitTests` | Boolean | JUnit discovery | `False` | `False` | `False` | `False` |
| `UnitTesting.RemoteApiEnabled` | Boolean | Remote test API | `True` | `False` | `False` | `False` (never on) |
| `UnitTesting.RemoteApiPassword` | String | Remote test API password | private value | not set | not set | not set (never) |

## Scheduled events

Times are in the scheduled-event time zone set in App Settings: **{{TIME_ZONE}}**. Proven on
Cloud: **no** (change to the date and environment once a test job has logged its local time).
Daylight saving moves wall-clock times with the zone; nothing is scheduled between 01:00 and 03:00.

| Event | Microflow | Schedule | Fires at | Local | Test | Acceptance | Production |
|---|---|---|---|---|---|---|---|
| `ChangeLog_Prune` | `Core.SCE_ChangeLog_Prune_Guarded` | Daily | 04:00 | on | on | on | on |

## Known log noise

Lines `check-logs` should treat as expected for this app (one line each, with why). Mendix's own
generic noise is already in the skill.

| Level | Message starts with | Why it is expected |
|---|---|---|
