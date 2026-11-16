# Mendix Project: Purchasing

Mendix **11.12.2** purchase-request → multi-level approval → purchase-order (with SAP sync) app.
You edit the model (`Purchasing.mpr`, an opaque binary) **through the Studio Pro MCP server** —
Studio Pro is open, holds the live model, and performs every write. `mxcli` is a **read-only**
fallback. This file is the operating manual; deep reference lives in `.ai-context/skills/`, read
**on demand**.

## Golden rules
1. **Work directly; never commit.** Make changes as approved, but NEVER `git commit` or
   `git push` (denied in settings + blocked by a PreToolUse hook). Josh reviews and commits
   from **Studio Pro** — a CLI commit loses metadata and can break Mendix Cloud deploy.
2. **Author through MCP, never through the disk.** `mcp__mendix__ped_*` / `pg_patch_page` are
   the authoring path. `mxcli exec`, `rename`, `widget init`, `docker` and `-c "<DDL>"` are
   **hard-blocked** (see *Why mxcli is read-only*).
3. **Read `mendix://studio-pro/system-prompt` before your first MCP tool call** — the server
   requires it — and call **`ped_get_schema` for a document type before you write it**.
4. **You never save and never run.** No Ctrl+S, no F5, no faking a save via `write_file`.
   The normal end state of a ticket is *live in Studio Pro, unsaved*. Say so at handoff.
5. **Disk is stale.** Every disk-based read — `mxcli` `SHOW`/`DESCRIBE`/`lint`/`oql`, the
   catalog, `git diff`, `mx check` — reflects the **last save**, not the live model. Either
   read through MCP, or state the staleness when you report a disk result.
6. **Gate before you build.** A **bug** gets a hypothesis approved *before* a plan; a **feature**
   goes straight to a plan. Either way the plan is approved before a single write. Stopping at a
   gate with nothing built is the expected outcome, not a failure to deliver.
7. **Stop after verifying — leave it uncommitted.** Summarize what changed so Josh can review,
   fill gaps, save, and commit. That review-and-commit is the human gate.

## The four channels
| # | Channel | Use for | Status |
|---|---------|---------|--------|
| 1 | **Studio Pro MCP** (`mcp__mendix__*`, `http://localhost:7782/mcp`) | all model authoring + live reads + validation | **primary** |
| 2 | **`mxcli` reads** (`SHOW`, `DESCRIBE`, `SEARCH`, `lint`, `oql`, catalog) | bulk exploration, lint rules, OQL against a running app, **and the MCP read gaps below** (snippets, layouts, call graph) | read-only, **stale until saved** |
| 3 | **Playwright** (`/test`) | real UI acceptance | pre-handoff only — **`tests/` doesn't exist on this project yet**, see `/test` |
| 4 | **`mxcli` writes / MDL / Docker** | — | **blocked** |

### Studio Pro MCP tools (17)
- **Model read:** `list_modules`, `ped_find_document`, `ped_list_folder`, `ped_read_document`,
  `pg_read_page`, `ped_get_schema`
- **Model write:** `ped_create_document`, `ped_update_document`, `ped_create_module`,
  `pg_patch_page`, `install_marketplace_module`
- **Validate:** `ped_check_errors` — the real gate. Validates Studio Pro's **in-memory** model,
  so it sees your unsaved edit; `mx check` cannot.
- **Files / knowledge:** `read_file`, `write_file`, `glob`, `read_skill`,
  `search_mendix_knowledge_base`

**Known limits.** The MCP server **cannot generate pages** — new pages are Maia-in-Studio-Pro
or hand-built via `pg_patch_page` on an existing one. There is no save, run, or commit tool.
Web fetches it initiates need approval inside Studio Pro. **Read gaps** — `pg_read_page` takes a
*page* name only (no snippet/layout equivalent), and there is no reverse-reference or call graph.
Try `ped_read_document` first, then fall back to mxcli: `/snippet` and
`.ai-context/skills/mxcli-fallback.md`.

**Confirm the target before your first write of a session.** The MCP server belongs to a
*Studio Pro instance*, not a project: it serves whatever that instance has open, and port 7782
is bound by whichever Studio Pro started first. Run `list_modules` and confirm you see
`PurchaseApprovals`, `DataConnect`, `SAPODataConnector` — if you don't (e.g. you see
`Main`/`Core`/`Titan_Theme`), you are pointed at another app on this host (Titan Time,
DataConnect-main, WebCoQuote-main).

### Why mxcli is read-only here
The host `mxcli` is **v0.12.0**; this model is **11.12.2**. v0.12.0 disk writes produce a model
11.12 refuses to load, `mxcli check` does **not** catch it, and v0.12.0 has no `--mcp` flag to
route the write through Studio Pro. Reads are unaffected.

## The development loop (per ticket)

Josh points at a ticket (**PUR-###**) or describes a problem. There is no Jira/Linear MCP
configured for this project, so tickets arrive by description, not by fetch.
**First decide which of the two paths it is — bug or feature — and say which one you're on.**
Both paths end at the same execute/verify steps; the bug path has one extra gate in front.

### Gate 1 — bugs only: the hypothesis
Investigate **read-only** first, then state **one** hypothesis:
- what you believe is causing it, and the **specific evidence** for it (document, microflow
  step, data — quoted, not paraphrased);
- what you'd expect to see if it were true, and what would **disprove** it;
- your confidence, honestly. "Most likely of three" is a useful answer; false certainty isn't.

**Then STOP.** No plan, no fix, no "while I'm here". If Josh disagrees, form the *next*
hypothesis from what his disagreement rules out — don't start trying fixes to see what sticks.
Features skip this gate entirely.

### Gate 2 — both paths: the plan
A numbered plain-language plan with **acceptance criteria written as concrete assertions** —
"`ped_read_document` on `PurchaseApprovals.Y` shows `X:Type`", "OQL `Z` returns N rows", "the
approver's overview lists the request after submit". Name what's **out of scope**. Use plan mode
so the plan comes back for explicit approval. **STOP until Josh gives the go.** Once approved,
also save the plan to `plans/PUR-<ticket>-<desc>.md` — this project keeps a durable record of
every approved plan there.

### Execute (only after the go)
1. **Explore.** Live: `list_modules` → `ped_find_document` → `ped_read_document`. Bulk sweeps:
   `mxcli search`, `SHOW IMPACT OF`, `SHOW CONTEXT OF` (stale caveat applies). Delegate large
   dumps to a subagent. Read the one relevant skill.
2. **Get the schema:** `ped_get_schema` for each document type you're about to create or update.
   Do not hand-shape a payload from memory.
3. **Write:** `ped_create_document` / `ped_update_document` / `pg_patch_page`. A PreToolUse hook
   takes a `git stash create` checkpoint of the last-saved state first.
4. **Validate:** `ped_check_errors`. Non-negotiable — the only check that sees the change.
5. **Verify with the cheapest check that fits, and show the evidence** (don't just claim it):
   - *Structure* (entity/attr/assoc/security/microflow shape) → `ped_read_document` /
     `pg_read_page` on the changed element. **No app run.**
   - *Data / logic behaviour* → ask Josh to press **F5** (local Jetty + HSQLDB, no container),
     then assert with `mxcli oql --direct --host localhost --port <admin-port> --token <pass>
     --json "…"`. Admin port/password come from App Settings → Configurations → Server.
   - *Real UI* → Playwright, once `tests/` exists (see `/test`).
6. **Review:** `/code-review` on what changed (correctness vs the ticket, not style).
7. **STOP — leave it unsaved and uncommitted.** Summarize the changes, name the elements you
   touched, restate the acceptance criteria against the evidence, and say plainly that it is
   live-but-unsaved in Studio Pro. **Deviations from the approved plan get called out here**,
   not buried.

### Gate 3 — after Josh accepts: tests
Only once Josh has looked at the change and said it's good. `tests/` doesn't exist yet on this
project — see `/test` for what setting it up (a Playwright/mxcli suite, mirroring TitanTime's)
would take. Until then this gate is manual verification per step 5 above.

## Session hygiene
- **One ticket per session; `/clear` between unrelated tickets.** Quality degrades as context
  fills. After two failed corrections on the same issue, `/clear` and re-prompt with what you
  learned — don't grind in a polluted context.
- **Scope tight:** name the exact entity/microflow/page and a pattern to mimic; state what's
  out of scope. **Scale the plan to the change** — a one-line change gets a two-line plan — but
  the Gate 2 approval still applies. There is no "too small to plan".
- If Studio Pro is closed or restarted, the MCP server goes with it — re-check `list_modules`
  before writing again.

## Communication style
- **Never dump raw tool payloads in chat** — not MDL, not PED JSON. Describe changes as a
  numbered plain-language list; after approval, apply them silently. Show the raw form only if
  explicitly asked.
- Report what you verified and how, including which channel the evidence came from (live MCP
  vs stale disk).

## Skills — read the ONE that matches; don't pre-load many
- **Start here:** `studio-pro-mcp` (the authoring path).
- **When MCP can't read it:** `mxcli-fallback` (snippets, layouts, call graph, Studio Pro closed).
- **Day-to-day:** `write-microflows`, `create-page`, `alter-page`, `generate-domain-model`
  / `mdl-entities`, `manage-security`, `demo-data`, `run-app`, `verify-with-oql`, `test-app`,
  `check-syntax`, `write-oql-queries`.
- **Patterns:** `patterns-crud`, `patterns-data-processing`, `validation-microflows`,
  `overview-pages`, `master-detail-pages`, `bulk-widget-updates`.
- **Integration (this app uses several):** `odata-data-sharing`, `rest-client`,
  `database-connections`, `business-events`, `java-actions`, `migrate-*`.
- Most skills were written for the MDL/mxcli era. Their **domain guidance still holds**
  (naming, patterns, Mendix semantics); their **mxcli-write commands do not** — translate those
  to `ped_*` calls. The server's own `read_skill` / `search_mendix_knowledge_base` are the
  Mendix-official second opinion. `docker-workflow` is retired — see `run-app`.
- Full index + per-skill detail in `.ai-context/skills/`. **Rule: read at most ONE skill
  before acting; read a second only if the first points to it.**

## Slash commands
`/explore` `/validate-project` `/lint` `/test` `/refresh-catalog` `/create-entity`
`/create-crud` `/diff-local` `/snippet`

(`/check-script` and `/diff-script` are retired — they validated MDL scripts for `mxcli exec`,
which is now blocked. Kept on disk for reference.)

## Project map
- **PurchaseApprovals** — the app (~289 microflows; naming `ACT_` (UI action) / `DS_` (data
  source) / `SUB_` (helper) / `VAL_` (validation); 28 entities; 99 pages; 2 workflows
  `PurchaseRequestItem` + `PurchaseRequestItem_Budgetary`). Core flow: `Request` →
  `RequestItem` → multi-level approval (amount / cost-center thresholds via `ApprovalLimit`,
  `Plant`, `PurchasingGroup`, `Employee`) → `PurchaseOrderHeader` / `PurchaseOrderItem` → SAP.
- **DataConnect** — embedded data-integration module (19 entities, consumed OData).
  **SAPODataConnector** — purchase-order sync to SAP.
- AI features: **GenAICommons / ConversationalUI / MCPClient / AgentCommons** (approval
  assistant). Other custom-wired: **Email_Connector**, **DocumentGeneration** (PO docs),
  **ExcelImporter / DataImporter** (bulk request import), **AuditTrail**, **XLSReport**.
  Everything else is standard Mendix marketplace/system.
- Roles: **Requester** / **Approver** / **CorporatePurchaser** / **PlantPurchaser** /
  **Administrator**. Auth = OIDC / MendixSSO.
- Tickets: **PUR-###**. (No Jira/Linear MCP is configured for this project.)

## Host workflow
Claude Code runs **on the Windows host** (no devcontainer) alongside an open Studio Pro 11.12.2.
Safety hooks (all match **both** the Bash and PowerShell tools):
- `guard-exec.sh` — blocks `git commit`/`git push` on any branch (`git -C <other-repo>` is
  exempt) and blocks every mxcli disk-write and `mxcli docker` form.
- `pre-write-checkpoint.sh` — on every mutating MCP tool, a real MPRv2 checkpoint via
  `git stash create` (captures `.mpr` **and** `mprcontents/`). It snapshots the *last saved*
  state; unsaved Studio Pro edits are undone with Ctrl+Z in Studio Pro.
- `post-write-remind.sh` — after a mutating MCP tool, restates: unsaved, validate with
  `ped_check_errors`, disk reads are stale.

The MCP server is registered in `.mcp.json` (project scope) and enabled in
`.claude/settings.local.json`. Enable it in Studio Pro under **Preferences → AI → MCP Server**
(port 7782) — Studio Pro must have `Purchasing.mpr` open for `list_modules` to show this app.
Durable backup of this config: `C:\Users\Josh\purchasing-agentic-config` (run `restore.ps1`
after a re-download, then re-activate settings). **Note:** `backup.ps1` there does not yet list
`.mcp.json` among the files it copies — add it if you want the MCP registration itself backed up.
