---
id: SPB-101
title: Projects load a chosen suite version and are told when they are behind
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-101 — Projects load a chosen suite version and are told when they are behind

## Context

Josh wants each project to point at the suite and pick up its updates. Today every project loads
the plugin straight from a folder on the laptop, and the installed copies are on different versions
(0.7.0 recorded for Brookfield and Ameristar while the source is 0.9.3).

## Acceptance criteria

- [x] Projects load the suite from the GitHub repo, not a laptop folder
- [x] Each project records the suite version it is on
- [x] A session in a project that is behind is told so, with what the newer version brings
- [x] Upgrading a project to a new version is one documented step

## Notes

From SPB-099 (plugin docs, 2026-11-03): a project pins the GitHub marketplace with `ref` on its `extraKnownMarketplaces` entry (a tag such as `mendix-agentic--v1.2.0`), and `autoUpdate` is set per marketplace. A version on `enabledPlugins` itself is not documented. Version ranges resolve against `<plugin>--v<version>` tags.


Gate 1 approved 2026-11-03 (reviews/spb-101-gate-1.html): Titan Time and WebCoQuote get this at onboarding; test copies stay on the laptop folder; upgrade is one command that shows what's new; the starter is turned off in Brookfield and Ameristar here.

Findings 2026-11-03, before building:
- Claude Code keeps one marketplace record per name per user (`known_marketplaces.json`; docs: "a user can't have two marketplaces with the same name registered at once"). So projects pinning *different* refs of `mendix-agentic` would fight over one record, and a test copy declaring it as a laptop folder would flip every project. Per-project `ref` pins (the SPB-099 note) are out.
- Tried on a scratch marketplace: a second dev listing in the repo can't reach the shared plugin folders. `../` sources are refused ("must start with ./"), and so are junctions ("link-traversing entry"). Headless `claude -p` doesn't register declared marketplaces; the CLI won't add a `file://` git source.
- Design instead: every real project declares the GitHub marketplace identically on a `release` branch that only moves at a release (no fight). A project's version is its own project-scope install, which stays put until upgraded (autoUpdate off). The project records it in `.claude/mendix-project.json` (`suite`). Test copies drop the marketplace and load the repo's plugins with `claude --plugin-dir <repo>\plugins`, the same way hands-off runs already do (`autonomous.loadPlugin`).
- `git ls-remote` of the private repo works non-interactively on this laptop (stored credential).

Built and released 2026-11-03: mendix-agentic 1.1.0 and mendix-starter 1.0.1 (repo commits c16b87e, 5f2cdb7, ea42106; tags `mendix-agentic--v1.1.0`, `mendix-starter--v1.0.1`; `release` branch at ea42106). Three fresh-context reviews ran: on the working tree (11 findings), on c16b87e (10) and on 5f2cdb7 (4, none high). All were fixed or disproved; the cache-cleanup worry was disproved by the test below. 68/68 tests pass (`node --test plugins/mendix-agentic/test/*.test.mjs plugins/mendix-starter/test/*.test.mjs`).

Evidence:
- **From GitHub, not a laptop folder.** The machine's marketplace record (`~/.claude/plugins/known_marketplaces.json`) is `{"source":"github","repo":"JoshNorris-Titan/mendix-agentic","ref":"release"}`. Brookfield (`89c7f47`) and Ameristar Orion X (`8bb927c`) declare it that way with `autoUpdate: false` and only `mendix-agentic@mendix-agentic` enabled; the starter is uninstalled in both. A real `claude -p` session in Brookfield reported plugin `mendix-agentic` 1.1.0 from `...\plugins\cache\mendix-agentic\mendix-agentic\1.1.0`, with no starter loaded. The user settings' laptop-folder declaration was replaced, then removed by `marketplace remove`. The test copies (spb-starter, spb-starter-rehearsal, spb-agentic-proof) have no declaration and no install; spb-starter got `autonomous.loadPlugin: true`.
- **Records its version.** `"suite": "1.1.0"` was written by the upgrade into both projects' `.claude/mendix-project.json`.
- **Told when behind.** In a real session start, the background check found 1.1.0 and cached its changelog (`plugins/data/mendix-agentic-mendix-agentic/`). The released 1.1.0 hook, run as a 1.0.0 copy against real GitHub with Ameristar's settings, gave: start 1 quiet (exit 0, check ran in the background in ~7 s); start 2 "this project is on 1.0.0; 1.1.0 is out. New: ... To move up, ask Claude to upgrade the suite." plus the changelog section in context. Not yet seen end to end in a real project: that needs a release after 1.1.0 (SPB-116, which also fixes the message's wording).
- **One step.** `upgrade.mjs --check` (6 s) then `upgrade.mjs` (7 s) in Brookfield: "Upgraded mendix-agentic 1.0.0 -> 1.1.0", with the real `claude plugin` commands nested in a session. Ameristar stayed on 1.0.0, and its cached copy got no `.orphaned_at` until Ameristar was upgraded too (the scratch test showed the same: cleanup only marks a version no project uses). Documented in the suite README, *Versions and upgrades*, and the `upgrade-suite` skill.
- Not pushed: Brookfield and Ameristar are ahead of origin (3 commits each, including SPB-100's), left for Josh.
