# Purchasing: project rules

The mendix-agentic suite provides the gates, the safety checks and the general rules; this file
holds Purchasing's own rules, and they win wherever they differ from the suite. Moved onto the
suite on 2026-11-15 (SPB-288); the rules below are the ones from the old setup that the suite
doesn't already give every session.

## The app

- Mendix **11.12.2** purchase-request → multi-level approval → purchase-order app, with the orders
  sent to SAP. `main\Purchasing.mpr`, saved by 11.12.2, so open it only in 11.12.2, with the
  suite's `open-studio-pro` (port **7783**, its own; Titan Time, WebCoQuote and DataConnect use the
  same Studio Pro version on 7782, 7787 and 7788, and only one 11.12.2 Studio Pro can be open at a
  time).
- Tickets are **`PUR-###`**, pasted into the session as text. There is no Jira or Linear connector
  for this project.
- **Josh saves, runs and commits.** Never press Ctrl+S or F5, and never fake a save through the
  connection's file writes. The normal end of a ticket is *live in Studio Pro, unsaved*; say so at
  the hand-off. Josh reviews, saves and commits from Studio Pro (a CLI commit loses metadata and
  can break the Mendix Cloud deploy).
- **Work on `main`, no ticket branch.** Changes stay uncommitted on the main line.

## Layout: nothing agentic goes in the team repo

```
Mendix\Purchasing\         <- sessions run HERE. All agentic config lives here.
  CLAUDE.md  .mcp.json  .playwright\
  .claude\                 mendix-project.json, settings.json
  .ai-context\skills\      Purchasing's integration notes, read on demand
  docs\lint-register.md
  plans\                   approved plans (PUR-###), and investigations that outlive a session
  work\                    the suite's working files (plans in progress, Gate 1 pages, hand-off notes)
  main\                    <- the Purchasing model repo (Team Server). Nothing agentic is committed there.
```

- Start sessions at the workspace root. A session opened inside `main\` still reads this file but
  has no suite and no Studio Pro connection; `main\.claude\settings.json` denies git commit, push
  and the destructive forms (reset --hard, checkout --, restore ., clean -f, stash drop/clear) there.
- The only agentic files in `main\` are gitignored: `.claude\lint-rules\` (where `mxcli lint`
  loads rules from, by design), `main\CLAUDE.md` (a pointer here), `main\.claude\settings.json`, and
  mxcli's catalog `.mxcli\`. The suite's restore point before each model write adds a snapshot
  object to `main\.git`; it is never committed or pushed.
- `main\mock-odata\` (gitignored, a local dev tool) is an offline stand-in for DataConnect's OData
  service, so the app can sync master data and submit orders without the real endpoint. See its
  README; it listens on `http://localhost:4004/odata/DataConnect/v1/`.
- `main\docs\dev-notes\` is the team's own notes and **is** in the team repo; leave it to Josh.
- `.playwright\cli.config.json` keeps `playwright-cli` headless, isolated, and on localhost
  8079-8085 only.
- **Backup:** none of this is in the team repo. `C:\Users\Josh\purchasing-agentic-config` holds a
  copy; run its `backup.ps1` after changing these files, and `restore.ps1` after a re-download.

## Modules owned elsewhere: not changed from Purchasing

- **`DataConnect`** here is the consumed OData service of the DataConnect app (19 entities, one
  consumed service), and **`DataConnect_UI`** comes with it. The contract belongs to the DataConnect
  project (`C:\Users\Josh\Mendix\DataConnect`); a hand edit here drifts from it and is lost on the
  next refresh. If Purchasing needs something different from DataConnect, the change is made in
  DataConnect and the service is refreshed here, and the plan says so.
- **`SAPODataConnector`** is the Marketplace module (7.1.6); it is updated from the Marketplace,
  never edited.
- All three are left out of lint (`lint.exclude`) for the same reason. Purchasing's own mappings and
  microflows that *use* them are Purchasing's, and change as normal.

## How a ticket runs here

The suite's six gates: 1 understand, 2 plan, 3 build, 4 review, 5 prove, 6 summary. On top of
them:

- **Bugs: one hypothesis before any plan.** At Gate 1 a bug also gets, after the plain summary, one
  hypothesis: what you believe causes it, the **specific evidence** (document, microflow step,
  data, quoted, not paraphrased), what you'd expect to see if it were true and what would disprove
  it, and your honest confidence. Then stop. If Josh disagrees, form the *next* hypothesis from
  what his disagreement rules out; don't try fixes to see what sticks. Features skip the
  hypothesis.
- **The plan** names what's out of scope and writes acceptance criteria as concrete assertions:
  "reading `PurchaseApprovals.Y` over the connection shows `X:Type`", "OQL `Z` returns N rows",
  "the approver's overview lists the request after submit". The suite writes it to
  `work\plans\<TICKET>.md`; once Josh approves it, also copy it to `plans\PUR-<ticket>-<short-desc>.md`:
  this project keeps a record of every approved plan.
- **The hand-off** (Gate 6, the summary) names every element touched, restates the criteria against
  the evidence, says plainly that it is live but unsaved, and calls out every deviation from the
  approved plan.

## Tests and verification

There are **no unit tests and no end-to-end suite** yet. The verification ladder replaces them; use
the cheapest rung that fits and show the evidence:

| What changed | How it's proven | App run? |
| --- | --- | --- |
| Entity, attribute, association, security, microflow shape | read it back over the connection | no |
| Model consistency | the connection's error check | no |
| Data or microflow behaviour | Josh presses F5 (local, HSQLDB); then `mxcli oql --direct --host localhost --port <admin-port> --token <pass> --json "..."` (admin port and password from App Settings > Configurations > Server) | yes |
| Something visible in the UI | `playwright-cli`, ad hoc, nothing kept | yes |

## mxcli is read-only here, and why

The host `mxcli` is **v0.12.0** and this model is **11.12.2**. v0.12.0's disk writes produce a model
11.12 refuses to load, `mxcli check` doesn't catch it, and v0.12.0 has no way to route a write
through Studio Pro. Reads are fine (and stale until Josh saves). The suite's command guard refuses
its writes, `docker` included. For what the connection can't read (snippets, layouts, the call
graph), use the suite's `lint-toolkit` (snippet, explore, diff, catalog). `main\mxcli` is a Linux
build left from the devcontainer era; use the host's `mxcli` on PATH.

## Reference notes

`.ai-context\skills\` keeps only Purchasing's integration notes: `odata-data-sharing`,
`rest-client`, `rest-call-from-json`, `json-structures-and-mappings`, `database-connections`,
`business-events`, `java-actions`, `java-dependencies`, `browse-integrations`. Read the one that
matches the task, at most one before acting. They were written for the old mxcli-write way of
working: their Mendix guidance holds, their mxcli write commands don't (the suite's
`studio-pro-authoring` is the authoring path).

- Never paste raw connection payloads or MDL in chat; describe changes as a numbered plain-language
  list, and show the raw form only when asked.

## Project map

- **PurchaseApprovals**: the app: 34 entities, 390 microflows, 90 pages, 2 workflows
  (`PurchaseRequestItem_V2`, `PurchaseRequestItem_Budgetary`). Microflows are named `ACT_` (UI action),
  `DS_` (data source), `SUB_` (helper) and `VAL_` (validation). Core flow: `Request` →
  `RequestItem` → multi-level approval (amount and cost-centre thresholds via `ApprovalLimit`,
  `Plant`, `PurchasingGroup`, `Employee`) → `PurchaseOrderHeader` / `PurchaseOrderItem` → SAP.
- **Administrative** and **AuthZ**: the app's own small helper modules.
- **DataConnect** / **DataConnect_UI**: DataConnect's consumed OData service (above).
  **SAPODataConnector**: the Marketplace SAP connector (above).
- AI features: **GenAICommons**, **ConversationalUI**, **MCPClient**, **AgentCommons** (the approval
  assistant). Other custom-wired Marketplace modules: **Email_Connector**, **DocumentGeneration**
  (PO documents), **ExcelImporter** / **DataImporter** (bulk request import), **AuditTrail**,
  **XLSReport**. Everything else is standard Mendix Marketplace or system. 32 modules in all.
- User roles (8): **Requestor** (spelled so in the model), **Approver**, **ApprovalManager**,
  **CorporatePurchaser**, **PlantPurchaser**, **Administrator**, **Impersonator**, and the guest
  role **Anonymous** (guest access is on). Sign-in is **OIDC** / **MendixSSO**.
