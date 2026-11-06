# Mendix Project: DataConnect

Mendix **11.12.2** data-integration hub — publishes/consumes OData (notably SAP). You edit the
model (`DataConnect.mpr`, an opaque binary) **through the Studio Pro MCP server** — Studio Pro is
open, holds the live model, and performs every write. `mxcli` is a **read-only** fallback. This
file is the operating manual; deep reference lives in `.ai-context/skills/`, read **on demand**.

> **DataConnect is embedded as a shared module in other apps** (Purchasing, …). A change here
> ripples into every consumer on their next update. That is not a reason to refuse work — it is a
> reason to name the blast radius before you write and again at handoff. See *Shared-module rules*.

## Golden rules
1. **Work on `main`; never commit.** Make changes directly on `main`, but NEVER `git commit`
   or `git push` (denied in settings + blocked by a PreToolUse hook). Josh reviews and commits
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
| 3 | **`playwright-cli`** (`/test`) | ad-hoc UI checks against a running app | rarely — this app is 1 UI page |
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
is bound by whichever Studio Pro started first. Josh routinely has several open. Run
`list_modules` and confirm you see **`DataConnect`, `DataConnect_UI`, `ZMX_MASTERDATA_SRV`** — if
you see `Main` / `Core` / `Titan_Theme` you are pointed at **Titan Time**; stop and say so.

### Why mxcli is read-only here
The host `mxcli` is **v0.12.0**; this model is **11.12.2** (upgraded from 10.24). v0.12.0 disk
writes produce a model 11.12 refuses to load, `mxcli check` does **not** catch it, and v0.12.0 has
no `--mcp` flag to route the write through Studio Pro. Reads are unaffected.

## Shared-module rules
DataConnect ships inside other apps. Before you write, and again at handoff, know which of these
you are touching — and say it out loud:

- **The published OData service** (`DataConnect` has exactly 1) and every entity/attribute it
  exposes. Renaming or removing an exposed member is a **breaking contract change** for every
  consumer. Adding is usually safe.
- **Entities consumed by other apps** — a delete-behaviour, validation or access-rule change
  travels with the module even when the consumer never asked for it.
- **The `ZMX_*_SRV` consumed-OData modules** — these mirror SAP service definitions. They are
  regenerated from SAP metadata; hand-edits get overwritten on the next refresh. Change the
  mapping in `DataConnect`, not the service module, unless the SAP contract itself moved.
- **Anything renamed.** Prefer `ped_update_document` over recreating: recreating reassigns
  identity and silently breaks the references — in this project, references you cannot see from
  here because they live in a different app.

None of this blocks the work. It changes what you flag at Gate 2 (*out of scope / blast radius*)
and what you write in the handoff summary.

## The development loop (per ticket)

Josh points at a ticket (**DC-###** — pasted as text; there is no Jira/Linear MCP configured for
this project) or describes a problem. **First decide which of the two paths it is — bug or
feature — and say which one you're on.** Both paths end at the same execute/verify steps; the bug
path has one extra gate in front.

### Gate 1 — bugs only: the hypothesis
Investigate **read-only** first, then state **one** hypothesis:
- what you believe is causing it, and the **specific evidence** for it (document, microflow
  step, OData payload, data — quoted, not paraphrased);
- what you'd expect to see if it were true, and what would **disprove** it;
- your confidence, honestly. "Most likely of three" is a useful answer; false certainty isn't.

**Then STOP.** No plan, no fix, no "while I'm here". If Josh disagrees, form the *next*
hypothesis from what his disagreement rules out — don't start trying fixes to see what sticks.
Features skip this gate entirely.

Integration bugs have one extra branch worth ruling out early: **is the fault in the Mendix model
or in what SAP returned?** They look identical from the UI. Check the mapping and the payload
before you rewrite logic.

### Gate 2 — both paths: the plan
A numbered plain-language plan (see *Communication style*) with **acceptance criteria written as
concrete assertions** — "`ped_read_document` on `DataConnect.Y` shows `X:Type`", "OQL `Z` returns
N rows", "the published service still exposes `A`, `B`, `C`". Name what's **out of scope** and
name the **blast radius** if the change touches a shared surface. Use plan mode so the plan comes
back for explicit approval. **STOP until Josh gives the go.**

### Execute (only after the go)
1. **Work on `main`** — no branch. Changes stay uncommitted.
2. **Explore.** Live: `list_modules` → `ped_find_document` → `ped_read_document`. Bulk sweeps:
   `mxcli search`, `SHOW IMPACT OF`, `SHOW CONTEXT OF` (stale caveat applies). Delegate large
   dumps to a subagent. Read the one relevant skill.
3. **Get the schema:** `ped_get_schema` for each document type you're about to create or update.
   Do not hand-shape a payload from memory.
4. **Write:** `ped_create_document` / `ped_update_document` / `pg_patch_page`. A PreToolUse hook
   takes a `git stash create` checkpoint of the last-saved state first.
5. **Validate:** `ped_check_errors`. Non-negotiable — the only check that sees the change.
6. **Verify with the cheapest check that fits, and show the evidence** (don't just claim it):
   - *Structure* (entity/attr/assoc/security/microflow shape, service contract) →
     `ped_read_document` / `pg_read_page` on the changed element. **No app run.**
   - *Data / logic behaviour* → ask Josh to press **F5** (local Jetty + HSQLDB, no container),
     then assert with `mxcli oql --direct --host localhost --port <admin-port> --token <pass>
     --json "…"`. Admin port/password come from App Settings → Configurations → Server.
   - *Live SAP round-trip* → Josh drives it; you read the result. Don't fire writes at SAP to
     see what happens.
7. **Review:** `/code-review` on what changed (correctness vs the ticket, not style).
8. **STOP — leave it unsaved and uncommitted.** Summarize the changes, name the elements you
   touched, restate the acceptance criteria against the evidence, call out any **shared surface**
   you touched, and say plainly that it is live-but-unsaved in Studio Pro. **Deviations from the
   approved plan get called out here**, not buried.

## Tests
There is **no E2E suite** in this project, by choice — DataConnect is an integration layer and
`DataConnect_UI` is a single page, so UI tests have almost nothing to bite on. The verification
ladder in step 6 is the substitute: structure via `ped_read_document`, behaviour via `mxcli oql`
against an F5 run. `playwright-cli` is available for one-off UI checks (`/test`) but nothing is
scripted or expected to be kept green.

## Session hygiene
- **One ticket per session; `/clear` between unrelated tickets.** Quality degrades as context
  fills. After two failed corrections on the same issue, `/clear` and re-prompt with what you
  learned — don't grind in a polluted context.
- **Scope tight:** name the exact entity/microflow/page and a pattern to mimic; state what's
  out of scope. **Scale the plan to the change** — a one-line change gets a two-line plan — but
  the Gate 2 approval still applies. There is no "too small to plan".
- If Studio Pro is closed or restarted, the MCP server goes with it — re-check `list_modules`
  before writing again.
- `plans/` still holds durable write-ups from the planner era and is a fine place for a
  cross-app investigation that outlives one session. It is **no longer the deliverable** — the
  Gate 2 plan goes in chat, via plan mode.

## Communication style
- **Never dump raw tool payloads in chat** — not MDL, not PED JSON. Describe changes as a
  numbered plain-language list; after approval, apply them silently. Show the raw form only if
  explicitly asked.
- Report what you verified and how, including which channel the evidence came from (live MCP
  vs stale disk).

## Skills — read the ONE that matches; don't pre-load many
- **Start here:** `studio-pro-mcp` (the authoring path).
- **When MCP can't read it:** `mxcli-fallback` (snippets, layouts, call graph, Studio Pro closed).
- **This app is mostly integration:** `odata-data-sharing`, `rest-client`,
  `json-structures-and-mappings`, `rest-call-from-json`, `database-connections`,
  `business-events`, `java-actions`.
- **Day-to-day:** `write-microflows`, `create-page`, `alter-page`, `generate-domain-model`
  / `mdl-entities`, `manage-security`, `demo-data`, `run-app`, `verify-with-oql`,
  `write-oql-queries`.
- **Patterns:** `patterns-crud`, `patterns-data-processing`, `validation-microflows`,
  `overview-pages`, `master-detail-pages`, `bulk-widget-updates`.
- Most skills were written for the MDL/mxcli era and carry a **RETIRED PATH** banner. Their
  **domain guidance still holds** (naming, patterns, Mendix semantics); their **mxcli-write
  commands do not** — translate those to `ped_*` calls. The server's own `read_skill` /
  `search_mendix_knowledge_base` are the Mendix-official second opinion.
- **Rule: read at most ONE skill before acting; read a second only if the first points to it.**

## Slash commands
`/explore` `/validate-project` `/lint` `/test` `/refresh-catalog` `/create-entity`
`/create-crud` `/diff-local` `/snippet`

## Project map
- **DataConnect** — the core module: **46 entities, 436 microflows, 167 pages, 40 constants,
  1 published OData service**. Microflow naming is `SUB_` (259) / `ACT_` (175), one `DS_`.
  A data-integration layer mapping external systems (esp. SAP) into Mendix.
  **DataConnect_UI** — the thin UI shell (1 page).
- **ZMX_*_SRV** — SAP OData **service modules** (`ZMX_CONFIGURATION_SRV`, `ZMX_FINANCE_SRV`,
  `ZMX_INVENTORY_SRV`, `ZMX_MASTERDATA_SRV`, `ZMX_PM_SRV`, `ZMX_PURCHASING_SRV`,
  `ZMX_SALES_SRV`) — each a consumed OData service definition (entities + one constant). Plus
  the marketplace **SAPODataConnector** v7.1.6.
- Other custom-wired marketplace modules: **Email_Connector**, **DocumentGeneration**,
  **ExcelImporter**, **AuditTrail**, **XLSReport**, **MxModelReflection**, **Encryption**,
  **UserCommons**. Everything else is standard Mendix marketplace/system. 30 modules total.
- Auth = **OIDC**. Tickets: **DC-###**.

## Host workflow
Claude Code runs **on the Windows host** (no devcontainer) alongside an open Studio Pro 11.12.2.
Safety hooks (all match **both** the Bash and PowerShell tools):
- `guard-exec.sh` — blocks `git commit`/`git push` on any branch (`git -C <other-repo>` is
  exempt) and blocks every mxcli disk-write and `mxcli docker` form.
- `pre-write-checkpoint.sh` — on every mutating MCP tool, a real MPRv2 checkpoint via
  `git stash create` (captures `DataConnect.mpr` **and** `mprcontents/`). It snapshots the *last
  saved* state; unsaved Studio Pro edits are undone with Ctrl+Z in Studio Pro.
- `post-write-remind.sh` — after a mutating MCP tool, restates: unsaved, validate with
  `ped_check_errors`, disk reads are stale, flag shared surfaces.

The MCP server is registered in `.mcp.json` (project scope) and enabled in
`.claude/settings.local.json`. Enable it in Studio Pro under **Preferences → AI → MCP Server**
(port 7782). Durable backup of this config: `C:\Users\Josh\dataconnect-agentic-config` (run
`restore.ps1` after a re-download, then re-activate settings).
