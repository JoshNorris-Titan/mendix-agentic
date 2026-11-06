# Test App

Ad-hoc verification against a **running** app. There is no scripted E2E suite in this project.

## Why there's no suite

DataConnect is an integration layer: `DataConnect_UI` is a single page, and the behaviour worth
asserting lives in microflows, mappings and the OData contract — not in the browser. The
verification ladder replaces it:

| What changed | How you prove it | App needed? |
|---|---|---|
| Entity, attribute, association, security, microflow shape, service contract | `mcp__mendix__ped_read_document` / `pg_read_page` | no |
| Model consistency | `mcp__mendix__ped_check_errors` | no |
| Data / microflow behaviour | `mxcli oql --direct …` against an F5 run | yes |
| Something visible in the UI | `playwright-cli`, ad hoc | yes |

Always show the evidence. "Verified" without the output it came from is a claim, not a result.

## Preconditions for anything in the bottom two rows

- **The app is running locally** — Josh presses **F5** in Studio Pro (local Jetty + HSQLDB, no
  container). You don't start it. If it isn't up, ask; don't try to boot it.
- The running app reflects the model **as of that F5**, not your unsaved MCP edits. A UI or OQL
  check proves nothing about a change Josh hasn't saved and re-run.
- Default URL `http://localhost:8080` (confirm against App Settings → Configurations → Server).

## OQL against the running app

```bash
mxcli oql --direct --host localhost --port 8090 --token '<m2ee-pass>' \
  --json "SELECT count(e.ID) FROM DataConnect.SomeEntity AS e"
```

See `.ai-context/skills/verify-with-oql.md` and `write-oql-queries.md` for query patterns.

## Ad-hoc UI checks

`playwright-cli` is available for one-off checks — open the page, snapshot, assert on
`.mx-name-*` selectors. Nothing is scripted and nothing is expected to be kept green, so don't
build a suite here without agreeing it with Josh first.

## SAP round-trips

Don't fire writes at SAP to see what happens. If a check needs a live round-trip, Josh drives it
and you read the result. An empty result from a local run is very often an unconfigured endpoint
rather than a defect — confirm which environment the active configuration points at before
concluding anything.
