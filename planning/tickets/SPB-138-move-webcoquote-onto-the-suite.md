---
id: SPB-138
title: Move WebCoQuote onto the suite
type: story
status: done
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

- [x] The move is done on `wq-proof` first, with `workspace-doctor.mjs` and the mirror's tests run there, before the real workspace changes
- [x] The workspace declares the suite from GitHub at `ref: "release"` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, has it installed at project scope, and records the version with `upgrade-suite`
- [x] `mendix-project.json` carries `jira` (`webcoindustries.atlassian.net`, `JJ4784`, server `atlassian-webco`), `outward.forbid` (mirror, `ui\`, port*, Claude, agent*), `lint.enabled` with its register, `identity.modules: ["SalesQuotation"]` and `reservedPorts`; `node <suite>/lib/settings.mjs` shows them read
- [x] Its own `model-code-review` skill and `model-code-reviewer` agent are gone; any project-only rows are project rules
- [x] Its `CLAUDE.md` keeps mirror confidentiality and mirror port 5180, cuts what duplicates the suite core (shown on the proof copy first), and any `/gate-1` reference points at `mendix-agentic:gate-1-understand`
- [x] The mirror runs on the suite's engine following `moves-webcoquote.md`, and its tests pass or each failure is filed as WebCoQuote's own work
- [x] It is decided, and noted here, whether hands-off runs start from the installed release or keep `autonomous.loadPlugin`
- [x] No file in the workspace is a private copy of a suite file (listed and checked against the suite)
- [x] `workspace-doctor.mjs` passes in the real workspace, and a session started there loads the suite; the personal `webcoquote` skill in `~/.claude/skills` is deleted

## Notes

From SPB-137 (2026-11-04, Titan Time's move, suite 1.10.0): (1) the suite refuses CLI git changes in the model repo, so the checkout's own changes (retired copies, CLAUDE.md) ride in Josh's next Studio Pro commit, not a branch; (2) if WebCoQuote's rules let Claude commit and push freely in its mirror or another side repo, list it in `git.freeRepos` (only plain `git -C <repo>` add/commit/push/branch shapes skip the question); (3) make the proof copy byte-identical to the real checkout (robocopy, dates included) or `css:verify` and line-ending-sensitive tests fail; (4) the doctor warns on agent files in the checkout until SPB-143; (5) the reviewer applies starter rules until SPB-144: carry WebCoQuote's model rules into every reviewer brief, as Titan's CLAUDE.md does; (6) its own screen-demo and pre-commit copies may need to stay until SPB-128/129, as Titan's did.

2026-11-04: Gate 1 at `reviews/spb-138-gate-1.html`, waiting on approval. Found while reading: unlike Titan Time, none of WebCoQuote's tooling is in `Sales-main` (the workspace `.claude` holds it all, no junctions), so the move writes nothing into the model repo. `wq-proof` is a week behind and holds practice commits; Gate 1 question 4 proposes a fresh proof copy instead. Sort so far: retire `agents/model-code-reviewer.md`, `agents/model-builder.md`, `commands/*`, `hooks/guard-git.py`, `hooks/post-write-remind.sh`, `skills/model-code-review`, `skills/jira-board` (suite `my-tickets`); keep until SPB-128/129/131 `skills/screen-demo`, `skills/pre-commit-check`, `hooks/guard-exec.sh`; to check: `hooks/post-port-remind.sh` (no suite equivalent found yet).

**Gate 1 approved (Josh, 2026-11-04), all recommendations:** (1) hands-off runs load the installed release, `autonomous.loadPlugin` goes; (2) `ui` goes in `git.freeRepos`; (3) remaining mirror test failures get a ticket here labelled `webcoquote`; (4) rehearse on a fresh copy, not `wq-proof`.

**Proof (2026-11-04)** on `C:\Users\Josh\Mendix\spb-138-proof\webcoquote` (robocopy of the real workspace, dates kept; `ui` with SPB-126's moves replayed from `spb-126-proof` as `spb126-moves.patch` plus 17 new files, CRLF files and `out/seed` copied byte for byte, then `engine.mjs upgrade` to 1.10.0). Settings written (`mendix-project.json` with jira, outward.forbid, identity, reservedPorts, lint, git.freeRepos, workflow.skip plan, mirror block; no loadPlugin), `settings.json` declares the suite and keeps `guard-exec.sh` (its git backstop removed, as Titan's) and `post-port-remind.sh`; retired `agents/*`, `commands/*`, `guard-git.py`, `post-write-remind.sh`, `model-code-review`, `jira-board`, `lint-rules/README.md` (its rows were Titan Time's; `docs/lint-register.md` starts with the two off rules only). `claude plugin install --scope project`; `upgrade.mjs --check` 1.10.0/1.10.0/1.10.0; `settings.mjs problems` []. Evidence in `reviews/spb-138-evidence/`: `proof-doctor.txt` (all clear), `proof-git-guard.txt` (ui add/commit allow; Sales-main commit/push, ui reset --hard, stash drop deny), `proof-mirror-tests.txt` (engine OK 1.10.0, tsc 0, eslint 0, flows SAME 96), `proof-vs-spb126.txt` (54 of 2,588 fail, the same 54 as SPB-126's after; filed SPB-152). CLAUDE.md cut 449 → 181 (`claude-md-cut.md`, `new-CLAUDE.md`). Changed from the SPB-112 list: `outward.forbid` uses port/ported/porting, not `port*` (it would refuse "Cloud Portal" in Gate 7's deploy checklist). Found: the suite's restore point (`git stash create` in the checkout) conflicts with WebCoQuote's "no pre-write checkpoint" rule; the mirror's `npm run port --apply` gets no suite restore point or error gate (filed SPB-151). Waiting on `reviews/spb-138-proof-review.html`.

**Proof review approved (Josh, 2026-11-04), all recommendations:** (1) the CLAUDE.md cut as drafted; (2) take the suite's restore point (WebCoQuote's "no pre-write checkpoint" rule is dropped); (3) no plan stop (`workflow.skip: ["plan"]`); (4) `outward.forbid` with port/ported/porting.

**Real move (2026-11-04).** Backups of every workspace file changed in `reviews/spb-138-evidence/real-before/`. Workspace files copied from the approved proof (`CLAUDE.md`, `README.md`, `docs/lint-register.md`, `.claude/mendix-project.json`, `.claude/settings.json`, the two kept hooks; retired files removed); `diff -rq` against the proof: identical. Mirror: the same moves replayed, tree identical to the proof's, `out/seed` mirrored; committed `c2320b2` in `ui` (no remote). `claude plugin install --scope project`; `upgrade.mjs --check` 1.10.0/1.10.0/1.10.0; `settings.mjs problems` []. Evidence: `real-doctor-and-guard.txt` (doctor all clear; hands-off `loadPlugin: false`, `proven: true`; git guard ui add/commit allow, Sales-main commit/push and destructive forms deny; guard-exec blocks `mxcli exec`); `real-mirror-checks.txt` (engine OK 1.10.0, tsc 0, eslint 0, flows SAME 96); `real-vs-spb126.txt` (the same 54 as SPB-126 plus 8 in three browser files whose page never loaded while a `claude -p` ran alongside; `real-rerun.txt`: all 23 tests in those files pass alone). `seed:all --check`: 40 fixtures stale against the checkout, from the model's commits since the mirror's last sync (2026-10-27; `086cab2` "Capital Letter in the Captions", `7753c07`, `416a088`): regenerating on the proof shows e.g. "Full name" → "Full Name"; Gate 2's `npm run sync` picks it up. The old engine can't run that check at all (it refuses RichText, `seed-check-before-move.txt`). `private-copies.txt`: only the 28 lint rules equal suite files (where `mxcli lint` reads rules, as Titan's); kept by decision: `screen-demo`, `pre-commit-check`, `guard-exec.sh`, `post-port-remind.sh`. Session start (`real-session-start.txt`): 26 `mendix-agentic:` skills, the core, `# WebCoQuote (the Sales app): project rules`, six gates with the plan step left out. Personal `webcoquote` skill moved to `~/.claude/skills-retired/` (as Titan's launchers). Hands-off runs start from the installed release (criterion 7). The proof copy's `ui` was regenerated with `seed:all` for the stale-fixture check; it is throwaway.


After the proof review (2026-11-04): criterion 5 asked for mirror port 5180 in `CLAUDE.md`, and the cut had left it only in `screen-demo`; added one bullet under *Layout* (the dev server on 5180, off Titan Time's 5173–5174), real and proof copy, 184 lines. Evidence page `reviews/spb-138-evidence.html`, waiting on Josh.

**Evidence approved (Josh, 2026-11-04):** close approved; the mirror being three model commits behind is left for the next ticket's Gate 2 sync. Page: `reviews/spb-138-evidence.html`.

**Close-out review (2026-11-04).** One fresh-context review of the real workspace (10 findings, none against the safety rules). Fixed in the workspace: (1) `ui\CLAUDE.md` is now the suite's manual and contradicts WebCoQuote (layout grids and Data grid 2 banned, port 5173, the suite's gate numbers, git asks first), and the old manual's state-of-the-mirror notes were lost: root `CLAUDE.md` *Layout* now lists each override, and the notes are in a new `ui\DIVERGENCES.md` (4 divergence rows plus the notes, dated; committed `7ac71b1`); (2) `post-port-remind.sh` wrote to stderr on exit 0, which Claude never sees: it now returns `additionalContext` JSON (tested: fires on `port --apply`, silent otherwise); (3) the read-`mendix://studio-pro/system-prompt`-first rule is back in `CLAUDE.md`; (4) the kept `pre-commit-check` pointed at the deleted lint README and had no secrets check: it now runs lint through `lint-register.mjs` and the suite's check S, and Gate 5 says so; (5) the restore point's snapshot in `Sales-main\.git` is recorded as Josh's exception in `CLAUDE.md` and `README.md`; (7) README port instructions name all four places and the `atlassian-webco` server; (8) `.ai-context` pointers to `/snippet`, `/diff-local`, `/refresh-catalog` now point at `lint-toolkit` references; (9) `guard-exec.sh` header describes `git.freeRepos`, cites SPB-131/SPB-153. Suite-side, filed: SPB-154 (session note names a skipped step by the suite's gate number), SPB-155 (the system-prompt rule is missing from the suite's core and authoring skill), and SPB-145 extended with the mirror-manual conflicts. Left: (10) `.claude\settings.json.bak-2026-10-30`, Josh's own backup, inert. `CLAUDE.md` is now 196 lines (`new-CLAUDE.md`). After the fixes: doctor all clear, `settings.mjs problems` [], engine OK 1.10.0. Board: SPB-153 filed (retire WebCoQuote's four kept copies), SPB-102 noted; nothing cancelled or deferred; no decision records exist.

