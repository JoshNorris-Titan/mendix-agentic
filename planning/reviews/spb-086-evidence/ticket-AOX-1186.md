# AOX-1186 — Add a proof route label constant

Type: task. Proof ticket for a hands-off run on Studio Pro 11.17 that commits through git, the
default commit route (SPB-086). Small and harmless; this is a proof copy, not the real app.

## What

Add one string constant to the Core module: `CONST_ProofRouteLabel`, default value
`11.17 git route proof`, exposed to the client: no. Put it where the house style puts Core's
constants, beside `CONST_BuildLabel`. Nothing uses it yet: no page, flow, role or security change.

## Acceptance

- `Core.CONST_ProofRouteLabel` exists with that default value.
- The model has no errors; the app starts.
