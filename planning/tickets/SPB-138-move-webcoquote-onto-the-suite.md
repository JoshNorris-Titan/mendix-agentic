---
id: SPB-138
title: Move WebCoQuote onto the suite
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-138 — Move WebCoQuote onto the suite

## Context

Split from SPB-102 (one ticket per project). WebCoQuote still runs on its own copies of skills,
agents and mirror code that the suite now provides. Until it moves, suite fixes have to be
copied in by hand. The workspace is `C:\Users\Josh\Mendix\WebCoQuote` (checkout `Sales-main`,
mirror `ui\`). The proof copy is `C:\Users\Josh\Mendix\wq-proof`. The facts each step relies on
are in SPB-102's Notes: SPB-101, SPB-103, SPB-105, SPB-106, SPB-109, SPB-111, SPB-112 and
SPB-126 (`reviews/spb-126-sort/moves-webcoquote.md`). Its Studio Pro (11.12.2) shares one MCP
port setting with Titan Time's, so the suite refuses writes until the right one is open.

## Acceptance criteria

- [ ] The move is done on `wq-proof` first, with `workspace-doctor.mjs` and the mirror's tests run there, before the real workspace changes
- [ ] The workspace declares the suite from GitHub at `ref: "release"` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, has it installed at project scope, and records the version with `upgrade-suite`
- [ ] `mendix-project.json` carries `jira` (`webcoindustries.atlassian.net`, `JJ4784`, server `atlassian-webco`), `outward.forbid` (mirror, `ui\`, port*, Claude, agent*), `lint.enabled` with its register, `identity.modules: ["SalesQuotation"]` and `reservedPorts`; `node <suite>/lib/settings.mjs` shows them read
- [ ] Its own `model-code-review` skill and `model-code-reviewer` agent are gone; any project-only rows are project rules
- [ ] Its `CLAUDE.md` keeps mirror confidentiality and mirror port 5180, cuts what duplicates the suite core (shown on the proof copy first), and any `/gate-1` reference points at `mendix-agentic:gate-1-understand`
- [ ] The mirror runs on the suite's engine following `moves-webcoquote.md`, and its tests pass or each failure is filed as WebCoQuote's own work
- [ ] It is decided, and noted here, whether hands-off runs start from the installed release or keep `autonomous.loadPlugin`
- [ ] No file in the workspace is a private copy of a suite file (listed and checked against the suite)
- [ ] `workspace-doctor.mjs` passes in the real workspace, and a session started there loads the suite; the personal `webcoquote` skill in `~/.claude/skills` is deleted

## Notes

From SPB-137 (2026-11-04, Titan Time's move, suite 1.10.0): (1) the suite refuses CLI git changes in the model repo, so the checkout's own changes (retired copies, CLAUDE.md) ride in Josh's next Studio Pro commit, not a branch; (2) if WebCoQuote's rules let Claude commit and push freely in its mirror or another side repo, list it in `git.freeRepos` (only plain `git -C <repo>` add/commit/push/branch shapes skip the question); (3) make the proof copy byte-identical to the real checkout (robocopy, dates included) or `css:verify` and line-ending-sensitive tests fail; (4) the doctor warns on agent files in the checkout until SPB-143; (5) the reviewer applies starter rules until SPB-144: carry WebCoQuote's model rules into every reviewer brief, as Titan's CLAUDE.md does; (6) its own screen-demo and pre-commit copies may need to stay until SPB-128/129, as Titan's did.

2026-11-04: Gate 1 at `reviews/spb-138-gate-1.html`, waiting on approval. Found while reading: unlike Titan Time, none of WebCoQuote's tooling is in `Sales-main` (the workspace `.claude` holds it all, no junctions), so the move writes nothing into the model repo. `wq-proof` is a week behind and holds practice commits; Gate 1 question 4 proposes a fresh proof copy instead. Sort so far: retire `agents/model-code-reviewer.md`, `agents/model-builder.md`, `commands/*`, `hooks/guard-git.py`, `hooks/post-write-remind.sh`, `skills/model-code-review`, `skills/jira-board` (suite `my-tickets`); keep until SPB-128/129/131 `skills/screen-demo`, `skills/pre-commit-check`, `hooks/guard-exec.sh`; to check: `hooks/post-port-remind.sh` (no suite equivalent found yet).
