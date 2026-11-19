# Studio Pro steps with no person

The connection (the `mendix` MCP server) can't reach everything. These scripts in `<scripts>` do
the rest through Studio Pro's internal model service, which `open-app.ps1` starts with a fresh
token each launch, or through Studio Pro's own UI. Every command reads its change back and refuses
on a mismatch. Every model write checks Gate 3 first (`gate.mjs`), because the approval hook only
sees connection tools. Run them from the workspace root. Proven on Studio Pro 11.12.6 (in the
studio-pro-box research) and 11.12.2 (on a copy of Titan Time); on another version, prove each
before relying on it.

- **Open, close, run:** `powershell -File <scripts>/open-app.ps1` (also starts the model
  service), `close-app.ps1`, `run-app.ps1 -Action start|stop`.
- **Layouts:** `node <scripts>/layout.mjs new|copy|add-placeholder|show …`. The connection can't
  read or write layouts at all.
- **Security:** `node <scripts>/security.mjs level|module-role|user-role|user-role-modules|page-access|show …`
  (`user-role-modules <UserRole> --add/--remove Mod.Role,...` changes an existing user role; proven on 11.12.2, 11.12.6, 11.15.0).
- **Java actions, theme order, constants, after-startup flow:**
  `node <scripts>/settings.mjs java-action|theme-order|config-constant|after-startup …`.
- **JSON structures and mappings:** `node <scripts>/json.mjs create|update|show <Module.Name> [sample.json]`, and
  `json.mjs mapping <Module.JSON_X> --import <Module.IMM_X> --export <Module.EMM_X>` (entities and mappings), on every
  version: the connection refuses mappings everywhere and JSON structures on 11.12.x. See `integrations.md`.
- **Nanoflows:** `node <scripts>/nanoflow.mjs new|show …` makes start → end only; anything more is
  `model.mjs create` with the activity JSON (copy the shape from an existing nanoflow with
  `show --json`). Converting a flow: `node <scripts>/convert.mjs <Module.Flow> microflow|nanoflow`.
- **Scheduled events:** `node <scripts>/jobs.mjs event-new … --daily 04:00`, then
  `event-set --enabled true` (UTC; "Server time" needs `model.mjs ops` on `timeZone`).
- **Task queues** (`node <scripts>/jobs.mjs …`, proven through `mx check` on 11.12.6 and 11.15.0, SPB-051):
  - `queue-new <Module.Q> [--parallel N|@Module.IntegerConst] [--cluster-wide true|false] [--doc "…"]`;
    `queue-set <Module.Q>` with the same flags plus `--excluded true|false`.
  - `queue-use <Module.Flow> --call <Module.Called> --queue <Module.Q>` puts that Call Microflow or Call Java
    Action on the queue; add `--retry fixed [--retries N --interval N]` or `--retry exponential [--retries N
    --initial N --max N]`, with `--unit seconds|minutes|hours`. `queue-off <Module.Flow> --call <Module.Called>`
    takes it off. When the flow calls the same thing twice it lists the activity ids; pick one with `--activity`.
  - `rename queue <Module.Q> --to <NewName>` repoints every call on it. `delete queue <Module.Q>` takes every
    call off it, so they run the work right away (Josh, SPB-051); `--replace-with <Module.Q2>` moves them there
    instead. Both run `restructure.mjs` plan and apply, with its checks.
- **Private values** (a constant's value kept outside the model and git):
  `powershell -File <scripts>/private-value.ps1 -Constant <Module.Name> -ValueFile <path>`.
- **Delete, rename or move** a document, folder or module: `node <scripts>/restructure.mjs plan …`, then
  `apply --plan <file>` (`studio-pro-authoring/reference/scripts.md`, *Delete, rename and move*). It fixes
  what depended on it, error-checks the result and undoes itself if anything is left broken (exit 1); exit 3
  means kept but a check couldn't answer, so say which in the run's notes for Josh. Never delete with
  `model.mjs delete`, which leaves every caller broken.
- **Anything else in the model:** `node <scripts>/model.mjs list|get|by-name|create|ops`.
  Shapes: `ped_get_schema` over the connection gives each type's current schema. Operations:
  `setProperty`, `createElement` + `insertElement`, `removeElement {unitId, elementId}`.
- **Menu-only steps** (Update security, Update all widgets): no script yet. Park them with the
  exact menu path, unless the model shows a property you can set instead.
- **Error check:** `mx check` with Studio Pro closed is the one to trust; Studio Pro's pane misses
  things, and the connection can't check layouts.
