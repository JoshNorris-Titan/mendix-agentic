# AOX-1176 — Add a build label constant

Type: task. Proof ticket for a hands-off run on Studio Pro 11.17 (SPB-076). Small and harmless.

## What

Add one string constant to the Core module: `CONST_BuildLabel`, default value `11.17 hands-off proof`,
exposed to the client: no. Put it where the house style puts Core's constants. Nothing uses it yet: no page,
flow, role or security change.

## Acceptance

- `Core.CONST_BuildLabel` exists with that default value.
- The model has no errors; the app starts.
