---
id: SPB-102
title: Move each project onto the suite
type: story
status: backlog
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-101, SPB-109, SPB-110, SPB-111, SPB-127]
requested_by: 
---

# SPB-102 — Move each project onto the suite

## Context

Move Titan Time, Brookfield, WebCoQuote and Ameristar Orion X onto the suite, one at a time,
each proven on a proof copy first. Their own rules stay theirs; pieces the inventory sent to the suite
are removed from the project. Split into one ticket per project when it is groomed.

## Acceptance criteria

- [ ] Each of the four projects runs on the suite with its own rules on top
- [ ] No project keeps a private copy of a suite file
- [ ] Each project's move was proven on a copy before its real checkout took it

## Notes

SPB-110 (2026-11-03): each project's move includes bringing its mirror under the suite's engine (`mirror/engine.mjs status`, Josh decides each listed file, then `upgrade`). Ameristar lists 9 files and Brookfield 4; Titan Time's and WebCoQuote's are sorted in SPB-126 first.


From SPB-101 (2026-11-03): moving a project onto the suite now means declaring the marketplace as `{ "source": "github", "repo": "JoshNorris-Titan/mendix-agentic", "ref": "release" }` with `"autoUpdate": false`, enabling `mendix-agentic@mendix-agentic` only, running `claude plugin install mendix-agentic@mendix-agentic --scope project`, and recording the version with the `upgrade-suite` script (suite README, *Versions and upgrades*). Brookfield and Ameristar Orion X are already loading 1.1.0 this way; Titan Time and WebCoQuote are still to do. Titan Time's and WebCoQuote's hands-off runs use `autonomous.loadPlugin`, which loads the suite from the folder the kickoff runs from. Decide here whether they then kick off from the installed release instead. Never declare a laptop-folder `mendix-agentic` marketplace in any project: it replaces the GitHub one for the whole machine.

From SPB-103 (2026-11-03): suite 1.2.0's reviewer covers what Titan Time's and WebCoQuote's own `model-code-review` skill and `model-code-reviewer` agent do (text files, hygiene, deploy readiness, level picked after the build, ticket read by the reviewer, changes from history, anonymous access). On moving each, those copies can retire; what stays project-only is their own checklist rows (Titan Time's week-vs-invoice-month rule, its e2e selector grep, its named anonymous grant), which become project rules. Titan Time keeps its lint rules in the checkout; `lint-register.mjs` reads `<workspace>/.claude/lint-rules`, so the move must settle where they live. Titan Time needs a register at `lint.register` (its README has the rows).

SPB-105 (2026-11-03): on the move, Titan Time sets `identity.marker` to its `/theme/web/_instance-id.scss` (contains `instance: main`) and WebCoQuote sets `identity.modules: ["SalesQuotation"]`. The suite now refuses a first write when the session's `mendix` server port differs from `mcpPort`, and when the port is served by a Studio Pro without the checkout open: 11.12.2's one global port setting is shared by Titan Time (7782) and WebCoQuote (7787), so expect that refusal until the right one is open. Run `workspace-doctor.mjs` in each workspace when moving it.

SPB-106 close-out (2026-11-03), settings each project needs on 1.4.0: Titan Time `jira: { site: "rapidappwerks.atlassian.net", project: "TT" }` (server `atlassian`, the default; proven read-only); WebCoQuote `jira: { site: "webcoindustries.atlassian.net", project: "JJ4784", server: "atlassian-webco" }` and `outward.forbid` from its CLAUDE.md rule (mirror, `ui\`, ported, Claude, agent tooling); any project whose CLAUDE.md names `/gate-1` points it at `mendix-agentic:gate-1-understand`.

From SPB-109 (2026-11-03, suite 1.5.0): the backup after every turn, the naming check and a run's role sign-ins are now opt-in (`backup.autoPush`, `naming.rules`, `workflow.roleScreens`). Brookfield's and Ameristar's settings already have `backup.autoPush: true` and `naming.rules: "starter"`, but those two lines aren't committed in their workspaces yet: commit them when each moves. Titan Time and WebCoQuote get no backup unless they set it (neither folder is a git repo today). `node <suite>/lib/settings.mjs` in a workspace shows what it will read.

SPB-111 (2026-11-03): when Brookfield and Ameristar load the suite version that injects the core, cut
their `CLAUDE.md` back to the project sections approved on SPB-111's evidence page, and set
`conventions: "starter"` in their settings. Not before: an older suite doesn't inject the core.
Also from SPB-111: Titan Time's and WebCoQuote's own `CLAUDE.md` files restate rules the core now gives every session (golden rules, gate habits, working style). When each loads 1.7.0, cut what duplicates the core, keeping the project's own wording where it differs, and show the cut on a copy first. Stays in backlog until SPB-127 publishes 1.7.0.
