# WebCoQuote `CLAUDE.md`: the cut (SPB-138, proof copy)

Old: `old-CLAUDE.md` (449 lines). New: `new-CLAUDE.md` (the proof copy's, 184 lines).

## Kept as WebCoQuote's own rules

| Section | Note |
| --- | --- |
| The app is Sales (naming history) | unchanged |
| Layout: the model project is never touched | trimmed; `wq-instance.ps1 doctor` → the suite's doctor and first-write checks |
| Confidentiality: the mirror is private | unchanged in substance; now also `outward.forbid` |
| Design direction: not Titan Time | unchanged |
| Saving and running | from golden rules 4, 5, 7 (the suite would let Claude save and run) |
| The gates | renamed to the suite's skills, each with only WebCoQuote's differences: decision log, behaviour-only lane, no styling fast lane, `blast`, port with `npm run port`, reviewer brief carries the project sections, no unit tests, no local-app look, mirror recordings, nothing about the mirror in the summary |
| Jira | now `jira` in settings; the `atlassian-webco` sign-in note kept |
| Port 7787 and the shared port setting | kept, shorter |
| Project map | kept (still empty) |
| How to report | no raw payloads; name the channel |

## Cut, because the suite now says it

| Old section | Where it comes from now |
| --- | --- |
| Golden rule 1 (never commit the model; destructive git) | core *Working in the app* + the suite's git guard |
| Golden rule 2 (author through MCP) | core + `studio-pro-authoring` |
| Golden rule 3 (system prompt, schema, check the app) | `studio-pro-authoring` + the suite's first-write checks (`identity.modules`, `mcpPort`) |
| Golden rule 6 (gate before you build) | core *How work runs* |
| Gate rules for every gate (enter at Gate 1, explicit approval, opt-out, questions stop at Gate 1) | core *How work runs* |
| Gate 3 pre-flight `wq-instance.ps1 uptodate` | the suite's first-write check (checkout current) |
| Gate 3 mechanics (timeouts, Ctrl+Z, nanoflows, format) | core + `gate-4-build` + `studio-pro-authoring` |
| Segments and `model-builder` | `gate-4-build` + `mendix-agentic:model-builder` |
| Reporting while you build | core + `gate-4-build` |
| Gate 4 level table and reviewer brief | `gate-5-review` + `mendix-agentic:model-reviewer` |
| Gate 6 shape, Josh Note, approval per comment | `gate-7-summary` |
| Subagent rules | core + `model-builder` / `model-reviewer` |
| The channels | `studio-pro-authoring` |
| Session hygiene | core *Working style* |
| Quiet mode is the default | core *Working style* (the two-list shape kept in *How to report*) |
| Skills list (`.ai-context`) | shortened into *Layout* |
| Slash commands, skills and agents | retired (lint toolkit, reviewer, builder, `jira-board` → `my-tickets`); kept tools listed in *Layout* |
| Host workflow (hooks, MCP registration) | the suite's hooks; `guard-exec.sh` and the port note kept in *Layout* |
| "No pre-write checkpoint" | **conflicts with the suite's safety floor**: the suite takes a restore point before every model write (`git stash create` in the checkout). Question on the review page. |
