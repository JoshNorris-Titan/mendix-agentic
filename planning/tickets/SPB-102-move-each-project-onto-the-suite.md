---
id: SPB-102
title: Move each project onto the suite
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-101, SPB-109, SPB-110, SPB-111, SPB-127, SPB-137, SPB-138, SPB-139, SPB-140]
requested_by: 
---

# SPB-102 — Move each project onto the suite

## Context

Move Titan Time, Brookfield, WebCoQuote and Ameristar Orion X onto the suite, one at a time,
each proven on a proof copy first. Their own rules stay theirs; pieces the inventory sent to the suite
are removed from the project. Split into one ticket per project when it is groomed.

## Acceptance criteria

- [x] Each of the four projects runs on the suite with its own rules on top
- [x] No project keeps a private copy of a suite file (the copies kept until the suite covers them are split out: SPB-142 Titan Time, SPB-153 WebCoQuote)
- [x] Each project's move was proven on a copy before its real checkout took it
- [x] Once the last project using each is on the suite, the personal copies `mendix-microflow-format`, `ticket-change-summary`, `open-instance` and `main` are deleted from `~/.claude/skills` (`demo` and `open-demo-instance` stay)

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

**From SPB-112's sort (2026-11-03, `reviews/spb-112-sort.html`, rows marked "project move").** Before each copy is removed, the project gets these:
- **Titan Time settings:** `jira` (site, `project: "TT"`, `cloudId: d57690da-0203-4420-9d34-7c45277bd305`, `server: "atlassian"`), `cloud.subdomain: "titantime100"` (else check-logs and deployment-summary stop with NO-APP), `lint.enabled: true` with its register, `identity.modules: ["Main","Core","Titan_Theme"]` and `identity.marker` (`theme/web/_instance-id.scss`), `reservedPorts`.
- **Titan Time docs:** `docs/log-nodes.md` (`Titan.*`) and a known-noise section in `docs/environments.md` (Titan.Approval token-too-short and no-open-project, Titan.Export assignment entry).
- **Titan Time rules** (its `CLAUDE.md`): its checkout carries `.claude/` on purpose (else the reviewer flags it as a stray); the e2e repo rules (sweep it, never add a spec unless Josh names one, fixes as their own PR, check its runs when Development is down); release-notes videos come from cloud dev only; migrations recorded by ticket in `docs/reference`; its docs map and deleting a finished plan; one `UnitTestContext` parameter allowed; week vs invoice-month; export/invoicing and email types as risk; the Anonymous `AssignmentAttachment_AssignmentEntry` grant; snippet history and the fold-and-register practice; styling fast lane and the lanes screen demos skip; mirror port 5173/5174.
- **WebCoQuote settings:** `jira` (`site: webcoindustries.atlassian.net`, `project: "JJ4784"`, `server: "atlassian-webco"`), `outward.forbid` (mirror, `ui\`, port*, Claude, agent*), `lint.enabled: true` with its register, `identity.modules: ["SalesQuotation"]`, `reservedPorts`.
- **WebCoQuote rules:** mirror confidentiality stays in its `CLAUDE.md`; mirror port 5180.
- **Personal copies** (SPB-112 Gate 1): delete `~/.claude/skills/mendix-microflow-format`, `ticket-change-summary`, `open-instance`, `main` and `webcoquote` once the last project using each is on the suite. `demo` and `open-demo-instance` stay.

**From SPB-126 (2026-11-04, suite 1.9.0).** The suite's mirror engine now holds both mirrors' changes; the move recipes are `reviews/spb-126-sort/moves-titan-time.md` and `moves-webcoquote.md` (proven on copies in `C:\Users\Josh\Mendix\spb-126-proof\`). Titan Time also needs `pages["Core.Login"].defaultRole = "Anonymous"` in `fixtures/data/sample.json` with its login baseline renamed to `@Anonymous` (layout gates now apply). Brookfield's screen tests (S2) and flows check can't run until its app has been built once in Studio Pro (no `deployment/` in the checkout): build it before proving its move. Titan Time's 8 new test failures on the move are its own (4 TT-742/814/815/817 "before" proofs, 4 ProgressBar goldens): fix or retire them in the project.

**Groomed 2026-11-04.** Split into SPB-137 (Titan Time), SPB-138 (WebCoQuote), SPB-139 (Brookfield) and SPB-140 (Ameristar Orion X); this ticket is now the roll-up and closes when they do. The Notes above are the shared facts those tickets point back to.

SPB-137 done (2026-11-04): Titan Time is on suite 1.10.0. Its personal launchers `main` and `open-instance` were moved to `~/.claude/skills-retired/`; `mendix-microflow-format` and `ticket-change-summary` wait for the last project; `webcoquote` goes with SPB-138.

SPB-138 done (2026-11-04): WebCoQuote is on suite 1.10.0. Its personal launcher `webcoquote` moved to `~/.claude/skills-retired/`; `mendix-microflow-format` and `ticket-change-summary` wait for the last project. Its kept tool copies retire in SPB-153; its 54 old mirror test failures are SPB-152; the mirror's port write gap (every project with a mirror) is SPB-151. Notes for Brookfield and Ameristar from it: replaying a recorded move as a patch needs the CRLF files copied byte for byte afterwards; run the full mirror tests alone (a concurrent `claude -p` made 8 browser tests time out); `outward.forbid` `port*` would refuse "Cloud Portal" in Gate 7's deploy checklist.

SPB-139 done (2026-11-04): Brookfield is on suite 1.10.0. Its first build and screen tests are SPB-156 (setup's navigation not done), its mirror backup SPB-157; the Cloud standing rules question is SPB-158; the mendix-package check SPB-159. Personal mendix-microflow-format and ticket-change-summary still wait for Ameristar (SPB-140).

SPB-140 done (2026-11-04): Ameristar Orion X is on suite 1.10.0 (proof `C:\Users\Josh\Mendix\spb-140-proof\ameristar`; its mirror's one old POC test failure is SPB-160). With it, the last project is on the suite, so the personal `mendix-microflow-format` (now the suite's) and `ticket-change-summary` (now `gate-7-summary`, SPB-112) moved to `~/.claude/skills-retired/`, as `main`, `open-instance` and `webcoquote` did; `demo` and `open-demo-instance` stay.

**Closed (2026-11-04).** Evidence per criterion: (1) SPB-137, SPB-138, SPB-139, SPB-140 all done, each workspace on 1.10.0 with its own `CLAUDE.md` and settings on top; (2) each move's doctor and copy check passed; the copies kept on purpose are split out into SPB-142 and SPB-153 (Notes above); (3) each was proven on a copy first (tt-proof, wq-proof, spb-139-proof, spb-140-proof); (4) `ls ~/.claude/skills-retired/` lists main, mendix-microflow-format, open-instance, ticket-change-summary, webcoquote, and `~/.claude/skills` still has demo and open-demo-instance.
