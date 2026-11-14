---
id: SPB-283
title: "guard-git refuses the suite's own scripts — false git matches and no trust for released suite code"
type: bug
status: backlog
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, git, hooks]
depends_on: []
requested_by: 
---

# SPB-283 — guard-git refuses the suite's own scripts — false git matches and no trust for released suite code

## Context

Reported from the 2026-11-13 orchestration run (SPB-269 rollout): about 50 guard-git refusals hit the suite's own
scripts — the mirror engine check, the settings reader (`lib/settings.mjs`), role-visibility, the pre-commit checks,
anon-access and the upgrade script. Checks were skipped, one upgrade had to be run by hand (a 14-minute stall), and
one agent spent 7 minutes working out what was being refused.

Confirmed on 2026-11-13 by running guard-git against `node|powershell -File|python <script>` for every script in
`plugins/mendix-agentic` (sweep script: see Notes). **79 of the suite's scripts are refused**, nearly all with
"git invoked through node cannot be analysed". Two separate causes, both in `hooks/guard-git.mjs`:

1. **False positives — scripts that never run git** (`scriptRunsGit`, the last branch, ~line 588). A non-shell script
   is refused when `involvesGit(text)` AND `/exec|spawn|system|subprocess|Popen|child_process|.../i` both match.
   - `involvesGit` uses `GIT_WORD`, which matches the bare word git anywhere: a comment ("point git at…"), a string,
     `.git`, `"git"` in a lookup table. Example: `lib/settings.mjs` mentions git in a comment and calls `regex.exec(...)`.
   - The second test is an unanchored substring: `RegExp.exec`, `execFileSync` for any program, `System.User`
     (common in Mendix data), "file system" in a comment all count.
   - `globIsGit` returns true when a word with `[` `*` `?` builds an invalid RegExp (`[ping,`, `argv[i`,
     PowerShell's `[Parameter(Mandatory)]`, `[string]$x`) — the parked SPB-251, which this ticket absorbs. This is why
     most `.ps1` files are refused ("git invoked through [CmdletBinding()]").
2. **Released suite scripts that run git by design have no way through.** `anon-access`, `role-visibility`,
   `lib/checkout.mjs`, the pre-commit checks, `upgrade.mjs` (marketplace refresh), `side-repos`, the autonomous
   scripts etc. really do spawn git. The guard can't see inside a script, so it refuses them all. Only
   `skills/version-control/scripts/vc.mjs` is exempted (SPB-240), and that one is gated by guard-vc.

Leaving it means every session that uses the suite's checks hits refusals or silently skips the checks.

## Acceptance criteria

- [ ] A non-shell script that never spawns git is not refused, even when it mentions git in comments/strings, calls
      `RegExp.exec`, runs other programs through child_process, or holds words like `[ping,`, `argv[i`,
      `[Parameter(Mandatory)]`. The git test for script text looks for git **as a spawned program** (e.g. `"git"` /
      `'git'` passed to execFile/spawn/exec/Start-Process/subprocess, `git ` at the start of an exec string, `& git`),
      not the bare word.
- [ ] `globIsGit` / `globCouldBeGit` no longer treat an invalid-RegExp word as git (SPB-251's criteria): `g?t`,
      `[g]it`, `*it.exe` used as a program are still refused.
- [ ] The suite's own released scripts that run git by design run without refusal, by a trust rule in guard-git:
      the exact file under this plugin's installed root (realpath, never a copy elsewhere), not one written by the same
      command. Scripts that can commit/push/merge/reset in a **Mendix model checkout** are NOT covered by the blanket
      rule — they stay refused or go through guard-vc's rule (Josh's explicit word), so the WebCoQuote "no model commit
      without Josh's word" rule (SPB-240) still holds. The list of exceptions is written in the code with the reason.
- [ ] Writing into the plugin's installed root from the shell or the Write/Edit tools is refused (or already is —
      show the evidence), so the trust rule can't be used by dropping a file there.
- [ ] Re-running the sweep shows no suite script refused except the listed model-writing ones; the before and after
      lists are saved under `planning/reviews/spb-283-evidence/`.
- [ ] Tests cover: a false-positive script allowed, a real git-spawning non-suite script still refused, a glob-git
      script still refused, a suite script allowed, a suite script copied elsewhere refused, a model-writing suite
      script still refused. All existing guard-git, guard-vc and hooks tests stay green.
- [ ] Shipped as a mendix-agentic patch/minor release with a CHANGELOG entry; SPB-251 moved to cancelled pointing here;
      SPB-250's `Array.of`/`.at()` workaround comment in `hooks/open-on-start.mjs` kept or removed to match.

## Notes

- Sweep used for the "before" list: for every `.mjs/.js/.ps1/.py/.sh` under `plugins/mendix-agentic`, feed guard-git a
  PreToolUse Bash event `node "<file>"` (or `powershell -File`, `python`, `bash`) with cwd = the plugin folder, and
  record any output. Re-create it as `planning/tools/guard-git-sweep.mjs` (or in the evidence folder) so it can be
  re-run.
- Scripts that genuinely spawn git (2026-11-13 grep): hooks/auto-push, before-write, suite-release; autonomous
  commit, gate-result, merge, page, park, run, side-repos, sp-merge.ps1, start; gate-5-prove style-reach;
  open-studio-pro launch; pre-commit-check change-set, commit-keys, project-checks; release-runbook cloud-read;
  studio-pro-authoring anon-access, lib/checkout, page-guard, probe-writes, role-visibility, workspace-doctor;
  upgrade-suite upgrade (through a git() helper); version-control vc. Each one needs a read to place it as
  read-only / non-model repo (trusted) or model-writing (excepted).
- Supersedes parked SPB-251.
- 2026-11-13: implementer stopped before it changed anything (no commit, no files left in any worktree). Josh is weighing removing guard-git and replacing it with permission deny rules (reset/checkout/clean/stash/commit/push/merge/rebase in Mendix projects), an optional pre-commit/pre-push hook in each app checkout, and keeping vc.mjs behind guard-vc. Back to backlog until he decides.
