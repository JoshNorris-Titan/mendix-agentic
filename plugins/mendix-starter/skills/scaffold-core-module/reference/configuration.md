# Configuration constants (Core → 998 Configuration)

Read this when creating the starter's constants, adding any new constant, or setting a run
configuration's constant values.

## Rules

- Every tunable value is a constant named `CONST_<Name>` in Core → `998. Configuration`. A
  hard-coded threshold, period, URL or size in a flow is a reviewer finding.
- **Secrets ship blank.** A constant holding a password, key or token has default `""`,
  `exposedToClient: false`, and is set and masked in the Mendix Portal per environment. Its
  register row has Secret = yes and `set` in each environment that needs it. Never write a real secret into a default, a run
  configuration, a JSON snippet or a doc.
- **Run configurations hold no real secrets.** Where a local value must not be in git, use
  `Settings$PrivateValue` (the value is "not stored in the model", per the 11.15 schema). The
  value is generated into a gitignored file in `.claude/state/` and Josh pastes it in Studio Pro
  (Sitting B1). On Ameristar Orion X the pasted unit-test password appeared in no file of the
  checkout (11.15.0); check again with `git status` in the checkout after each paste.
- **Only Boolean switches that are safe when off.** A switch that unlocks something dangerous
  defaults to `False`, so a missing Portal value leaves it off.
- Every new constant gets a row in `docs/environment-register.md` in the same change.

## The starter's constants

| Constant | Type | Default | Local configuration | Purpose |
|---|---|---|---|---|
| `CONST_IsTestEnv` | Boolean | `False` | `True` | The test switch: seed and reset flows, the test-proof endpoint. Off in every Cloud environment except where the register says otherwise. |
| `CONST_ProductionUrl` | String | the production URL if known, else `""` | (default) | Seed and reset refuse when the app's root URL starts with this. Not a secret, so it may ship as the default. |
| `CONST_ChangeLogRetentionDays` | Integer | from the defaults (730) | (default) | Change-log rows older than this are pruned. |
| `CONST_BatchSize` | Integer | `500` | (default) | Rows per batch for migrations and bulk jobs (500–1,000). |
| `CONST_TestAccountPassword` | String | `""` (secret) | private value: generated into `.claude/state/test-account-password`, pasted by Josh in Sitting B1 | Password for seeded test accounts. Seeds refuse when blank. Set in a Cloud test environment's Portal only if the register says seeding is allowed there. |

`scaffold-verification` adds the Unit Testing module's overrides to the same local configuration.

## Register rows

Rows for `docs/environment-register.md` (format and cell values from `new-mendix-project/reference/environments.md`:
`default`, `set` for a secret, `blank`, or a literal; events `on`/`off`). Every Cloud environment
column gets the value shown unless the kickoff or a later plan says otherwise.

| Constant | Type | Secret | Model default | every Cloud environment | Notes |
|---|---|---|---|---|---|
| `Core.CONST_IsTestEnv` | Boolean | no | `False` | default (`True` only in a test environment the register names; never production) | test switch |
| `Core.CONST_ProductionUrl` | String | no | production URL or blank | default; production: its own URL if the default is blank | seed/reset refuse here |
| `Core.CONST_ChangeLogRetentionDays` | Integer | no | from the defaults | default | change-log prune age |
| `Core.CONST_BatchSize` | Integer | no | `500` | default | rows per batch |
| `Core.CONST_TestAccountPassword` | String | yes | blank | blank (`set` only where seeding is allowed) | seeded accounts |

| Scheduled event | Flow | Runs | every Cloud environment | Notes |
|---|---|---|---|---|
| `ChangeLog_Prune` | `Core.SCE_ChangeLog_Prune_Guarded` | daily 04:00 business time (unproven on Cloud) | on | prunes past retention |

`scaffold-verification` adds the `UnitTesting.*` rows (`blank`/`False` everywhere in Cloud).

## Creating one

`ped_find_document` (`Constants$Constant`, module `Core`), then `ped_get_schema` for
`Constants$Constant` (constructor), then:

```json
{"documents":[{"documentType":"Constants$Constant","moduleName":"Core",
  "documentName":"CONST_IsTestEnv","folderPath":"998. Configuration",
  "documentContent":{"$Type":"Constants$Constant","type":"Boolean",
    "defaultValue":"False","exposedToClient":false}}]}
```

Defaults are strings whatever the type: `"False"`, `"500"`, `""`. Send `exposedToClient: false`
explicitly. Constants were created over the connection on Ameristar Orion X (11.15.0); a refused create is
parked as a Sitting B6 row with the table above.

## Local run configuration overrides

Run configurations live in `Settings$ProjectSettings` → the `Settings$ConfigurationSettings`
part → `configurations[]`; each has `constantValues[]` of `Settings$ConstantValue`
(`constant` = qualified name, `sharedOrPrivateValue` = `Settings$SharedValue {value}` or
`Settings$PrivateValue`). Find the part and the configuration by `$Type` and `name`, never by
index. Add one override:

```json
{"documentType":"Settings$ProjectSettings","operations":[
 {"path":"/settingsParts/<i>/configurations/<j>/constantValues",
  "operation":{"type":"add","value":{"$Type":"Settings$ConstantValue",
   "constant":"Core.CONST_IsTestEnv",
   "sharedOrPrivateValue":{"$Type":"Settings$SharedValue","value":"True"}}}}]}
```

The local configuration is the one named `Default` unless the project's own rules say otherwise.
Also set, on that configuration, `runtimePortOnlyLocal: true` so the local app answers only on
this machine (schema default `false`). Configuration writes landed on Ameristar Orion X (11.15.0). Add
the override first, then set its `sharedOrPrivateValue` in its own operation: a nested value in
the same add is silently dropped. A refused write is parked as a Sitting B6 row (App Settings →
Configurations → Edit → Constants).

## Using a constant

In expressions, `@Core.CONST_IsTestEnv`. Never copy a constant's value into a flow or a test;
a test that needs a different value creates its data so the constant's value is irrelevant.
