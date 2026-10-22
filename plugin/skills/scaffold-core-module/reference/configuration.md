# Configuration constants (Core → 998 Configuration)

Read this when creating the starter's constants, adding any new constant, or setting a run
configuration's constant values.

## Rules

- Every tunable value is a constant named `CONST_<Name>` in Core → `998. Configuration`. A
  hard-coded threshold, period, URL or size in a flow is a reviewer finding.
- **Secrets ship blank.** A constant holding a password, key or token has default `""`,
  `exposedToClient: false`, and is set and masked in the Mendix Portal per environment. Its
  register row says "secret: Portal, masked". Never write a real secret into a default, a run
  configuration, a JSON snippet or a doc.
- **Run configurations hold no real secrets.** Where a local value must not be in git, use
  `Settings$PrivateValue` (the value is "not stored in the model", per the 11.15 schema) and give
  Josh the value to enter in Studio Pro. Where it is stored is unverified on 11.15; check
  `git status` in the checkout after he enters it and report if the value shows up in a tracked file.
- **Only Boolean switches that are safe when off.** A switch that unlocks something dangerous
  defaults to `False`, so a missing Portal value leaves it off.
- Every new constant gets a row in `docs/environment-register.md` in the same change.

## The starter's constants

| Constant | Type | Default | Local configuration | Purpose |
|---|---|---|---|---|
| `CONST_IsTestEnv` | Boolean | `False` | `True` | The test switch: seed and reset flows, the test-proof endpoint. Off in every Cloud environment except where the register says otherwise. |
| `CONST_ProductionUrl` | String | the production URL if known, else `""` | (default) | Seed and reset refuse when the app's root URL starts with this. Not a secret, so it may ship as the default. |
| `CONST_ChangeLogRetentionDays` | Integer | Josh's answer (730) | (default) | Change-log rows older than this are pruned. |
| `CONST_BatchSize` | Integer | `500` | (default) | Rows per batch for migrations and bulk jobs (500–1,000). |
| `CONST_TestAccountPassword` | String | `""` (secret) | private value Josh enters | Password for seeded test accounts. Seeds refuse when blank. Set in a Cloud test environment's Portal only if the register says seeding is allowed there. |

`scaffold-verification` adds the Unit Testing module's overrides to the same local configuration.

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
explicitly. Constant creation over the connection is unverified on 11.15 (find works); if it is
refused, give Josh the table above to create by hand.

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

The local configuration is the one named `Default` unless the project manual says otherwise.
Also set, on that configuration, `runtimePortOnlyLocal: true` so the local app answers only on
this machine (schema default `false`). Configuration writes are unverified on 11.15; if refused,
list the overrides for Josh (App Settings → Configurations → Edit → Constants).

## Using a constant

In expressions, `@Core.CONST_IsTestEnv`. Never copy a constant's value into a flow or a test;
a test that needs a different value creates its data so the constant's value is irrelevant.
