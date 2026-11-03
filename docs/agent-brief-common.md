# Common brief for build agents (mendix-starter)

You are building part of Josh's **Mendix starter**: a Claude Code plugin (`plugin/` in
`C:\Users\Josh\Desktop\mendix-starter`) that sets up and runs new Mendix apps built with Claude
over the Studio Pro MCP connection, Studio Pro 11.15.0.

## Read first
1. `docs/starter-decisions.md`: every decision made. It is the source of truth; follow it exactly.
2. The relevant layer in `docs/starter-layers-review.html` (the `LAYERS` array in the `<script>`;
   each item is [title, description, source, pick]; "keep" = adopted). Also the `NEVER` array.
3. `docs/starter-full-review.html`, the `THEMES` array: the 19 shortlisted items in its `SHORT`
   list were adopted (see decisions file); the rest are **not decided**. Raise any you think your
   piece needs in your report instead of building them.
4. `plugins/mendix-agentic/skills/studio-pro-authoring/SKILL.md` and `reference/tested-limits.md`: how the Studio
   Pro connection behaves on 11.15 (writes save themselves; snippets, layouts and nanoflows
   unreachable; access can be removed; an access rule inside a new entity add is dropped; run/stop
   the app via `execute_handler` `mendix_app`; Studio Pro's own skills at `/skills/<name>/SKILL.md`).
5. Existing plugin conventions: look at `plugins/mendix-starter/skills/scaffold-workspace/` and
   `plugins/mendix-agentic/skills/gate-2-plan/` (SKILL.md frontmatter with name + a description that says when to
   use it; templates in a `templates/` folder; scripts in Node `.mjs`, no Python for new code).

## Rules
- **Never modify anything under `C:\Users\Josh\Mendix\Titan Time\`.** Reading it is fine.
- **Read-only against the POC app.** The Ameristar Orion X POC is open in Studio Pro 11.15 on
  port 7790. You may call read-only tools through
  `node plugins/mendix-agentic/skills/studio-pro-authoring/scripts/mcp-call.mjs 7790 <tool> '<json>'`
  (`tools`, `list_modules`, `ped_find_document`, `ped_list_folder`, `ped_read_document`,
  `pg_read_page`, `ped_get_schema`, `ped_check_errors`, `read_file`, `glob`, `query_handlers`
  list/getDetails). **Never** call a write tool (`ped_create_*`, `ped_update_document`,
  `pg_patch_page`, `write_file`, `execute_handler`). Write paths are tested later with Josh.
- **Do not edit shared files**: `plugins/mendix-agentic/hooks/hooks.json`, `plugins/*/.claude-plugin/plugin.json`,
  `plugins/mendix-agentic/CHANGELOG.md`, `plugins/mendix-agentic/test/hooks.test.mjs`, `plugins/mendix-starter/skills/scaffold-workspace/**`,
  `docs/starter-decisions.md`, any `CLAUDE.md`. Put what they need in your report; the main
  session integrates it.
- Write only the files your brief names (new files are fine inside your own folders).
- Plain, direct sentences. Keep SKILL.md front pages short (under ~150 lines); detail goes in
  `reference/` files next to them. No mxcli anywhere. No Atlas classes, design properties,
  building blocks, templates or layouts.
- Skills that write to an app must say exactly which steps are manual Studio Pro steps for Josh
  (layouts, anything the connection refuses), and must end with checks that report
  passed / failed / not run.
- Mark anything you could not confirm on 11.15 as `(unverified on 11.15)`.
- Do not launch subagents.

## Report (your final message)
1. Files written, one line each.
2. What the main session must integrate: hooks.json entries, manual sections (as exact text for
   the `<!-- section: model … -->` markers or new markers), CHANGELOG lines, entries for
   `new-mendix-project`'s run order.
3. What is untested and what needs Josh.
4. Undecided review items you think matter for your piece.
