---
id: SPB-254
title: Suite release check and upgrade — port the studio-agentic SAG-055 review fixes
type: bug
status: done
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, studio-agentic-twin]
depends_on: []
requested_by: studio-agentic SAG-174
---

# SPB-254 — Suite release check and upgrade — port the studio-agentic SAG-055 review fixes

## Context

studio-agentic ported this suite's hooks/suite-release.mjs, hooks/suite-version.mjs and skills/upgrade-suite/scripts/upgrade.mjs as its SAG-055. Two no-context review rounds there (studio-agentic commits cabe522 and 15a8d1d, release 0.8.0) found ten problems that the originals here still have; studio-agentic SAG-174 asks for the twin fix here (Josh approved). Left alone: a session start or upgrade run from inside a git operation can rewrite another repository's origin; a killed refresh can block changelog reads for good; a broken mendix-project.json crashes the upgrade after the install has moved; non-versions compare as equal; one data-folder failure hides the reload notice; recording the version can reformat the whole project file; claude can be picked up from the project folder; a claude step can be reported as timed out (and a stale pid killed) when it finished; another plugin sharing the data folder can have its files overwritten.

## Acceptance criteria

- [x] Every git call in hooks/suite-release.mjs and every claude step in the upgrade run without the inherited repo-locating, config-injecting and repo-format GIT_* variables (GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_NAMESPACE, GIT_CEILING_DIRECTORIES, GIT_CONFIG*, GIT_CONFIG_KEY_n/VALUE_n, GIT_DEFAULT_HASH, GIT_DEFAULT_REF_FORMAT, GIT_REF_STORAGE and the rest of the studio-agentic list); a test with them pointing at another repo shows that repo untouched and the notice still right
- [x] A stale lock (shallow.lock, config.lock) in the releases repository is recovered: the read deletes the repository and retries once; a test shows the next release's changelog is read
- [x] The upgrade checks .claude/mendix-project.json before any claude step: invalid JSON, empty, or not an object is REFUSED (exit 2, no stack trace, "Nothing changed"), with --check too; a test shows no claude call and the file byte-identical
- [x] Versions parse padded (1.0 = 1.0.0, pre-release/build ignored) and a non-version compares as NaN (never equal); an installed version that is not one is refused before any claude step
- [x] A data folder that cannot be made does not drop the reload notice (test)
- [x] Recording "suite" replaces only that value (indent, CRLF, BOM, number spelling, key order kept; inserted as first key when missing; a new file is standard JSON) and refuses rather than rewrites when the edit cannot be made exactly; a non-version is never recorded (tests)
- [x] claude is resolved by full path from PATH, skipping relative entries and entries inside the project (also through realpath, 8.3 short names and junctions), and run with that PATH and NoDefaultCurrentDirectoryInExePath=1 in the project folder (Windows tests with planted claude.cmd/node.cmd)
- [x] A claude step's outcome is decided on exit, not pipe close (1 s pipe grace); only a real timeout kills the step's tree (taskkill /T); tests for a timeout and for a child left holding the pipes
- [x] Every file in the plugin data folder starts with mendix-agentic, the releases repository carries an ownership mark and a foreign folder of that name is left alone; a relative CLAUDE_PLUGIN_DATA is ignored (test)
- [x] A recorded suite that is not a version is pointed at the mendix-agentic:upgrade-suite skill, not /reload-plugins (test)
- [x] The mendix-starter step goes through the same claude runner (same env, PATH, timeout rules)
- [x] node --test plugins/mendix-agentic/test/*.test.mjs passes on the branch

## Notes

2026-11-07: filed from studio-agentic SAG-174 (Josh approved the port). Work is on branch port/sag174-suite-release in the worktree .claude/worktrees/sag174-port, not the main checkout; the version bump and CHANGELOG entry are left to the release.

2026-11-07, evidence (branch port/sag174-suite-release, commit d6c9f85, not merged or released): each criterion is
covered by a case in plugins/mendix-agentic/test/suite-version-review.test.mjs (review 1.1 to 2.7, the twins of
studio-agentic's tests/suite-version-review1/2.test.mjs, plus the mendix-starter case); the shared set-up moved to
test/suite-version-helpers.mjs. `node --test plugins/mendix-agentic/test/*.test.mjs` on the branch: 432 tests, 432
pass, 0 fail (2 min 34 s). Still to do: the no-context review, the release (version bump and CHANGELOG entry), and
the merge.

2026-11-07, merged and released: `git merge --no-ff port/sag174-suite-release` on main = 495e1e9 (the branch carries review round 1, 0c6c511, after the first no-context review). Full suite on main after the merge: 436 of 436 pass. Released in mendix-agentic 1.25.0: release commit 9e2a7e3 (plugin.json 1.25.0, CHANGELOG entry), tag mendix-agentic--v1.25.0; `git ls-remote origin` shows main, release and the tag all at 9e2a7e3. Full suite on the release commit (after SPB-255 merged too): 448 of 448 pass.
