# Changelog

## 0.3.0 (2026-10-22)

Third build step: the gates.

- Skills `gate-2-plan` (plan file in `work/plans/` with requirements, documents, decision log,
  checks, review tier and level; plan critique for risk-surface changes; the "nothing open"
  shortcut still writes the file), `gate-4-build` (decision report; speak only when blocked; runs
  straight into review), `gate-5-review` (levels 1–5 from the plan; reviewers get the contract,
  never the reasoning; dismissing a finding needs evidence; adjudicator at 4–5), `gate-6-verify`
  (evidence or NOT RUN; Claude runs unit tests and looks at each changed screen as each role; no
  blind tests), `gate-7-summary` (three-way change-list reconciliation, one process lesson, post
  only the approved text, paste when no ticket system), and `handoff`. Gate 1 stays the global
  `gate-1` skill; Gate 3 arrives with the mirror.
- Agents `model-reviewer` (Titan Time's review checklist updated for 11.15 and the starter's
  rules; checks the build against the plan's requirements and documents; keeps project memory of
  recurring findings), `plan-critic` and `adjudicator`.
- Hook `guard-reviewers`: the three review agents can write only to their memory folder.
- Session start lists parked plans (Status not done).
- The workspace manual's gates section (87-line manual).

## 0.2.0 (2026-10-22)

Second build step: authoring.

- **studio-pro-authoring** skill: a 91-line front page (rules before and after every write, the
  never-list, traps, and a table of which Studio Pro skill and which starter chapter to open),
  16 reference chapters written against the live 11.15.0 schemas, and `tested-limits.md`
  recording what was tested on which version. Chapters defer to Studio Pro's own skills
  (served over the connection on 11.15) for mechanics and cover only where the starter
  differs. The 46-file Titan Time library is not carried over.
- **Handler guard** (11.15): `vc_commit` / `vc_push` through `execute_handler` are denied;
  `mendix_app` run/stop asks; a Marketplace install gets a restore point.
- **Error-check gate** understands 11.15's `ped_check_errors` filters (name prefix, type), so a
  filtered check clears only what it covered.
- **mendix-microflow-format** and **mendix-nanoflows** now ship in the plugin; the formatter
  reads the workspace's own port, and the mxcli batch script and fallbacks are dropped.
- Connection scripts: `mcp-call.mjs` (any tool, or the tool list), `probe-readonly.mjs`, and
  `probe-writes.mjs` (throwaway module; run only with Josh's approval).
- Connection re-test on 11.15.0, recorded in `tested-limits.md`: **writes save themselves**
  (disk and git change with no Ctrl+S); access can be reduced (roles and rules); snippets and
  layouts are refused on create; an access rule inside a new entity is silently dropped;
  running and stopping the app works. Front page and the workspace manual's golden rules
  rewritten to match.
- `allowRunApp` in `.claude/mendix-project.json` (true in the template, Josh's choice): when
  true, `mendix_app` run/stop no longer asks.

## 0.1.1 (2026-10-22)

First real run: the Ameristar Orion X POC workspace.

- Auto-backup: fixed a path bug that dropped the first character of the first changed file
  when git listed a modified tracked file first; stopped printing git's expected first-push
  error into the session.
- scaffold-workspace: Studio Pro downloads to `<App>-main` by default, so the skill now covers
  finding and moving the checkout safely; the trust dialog and the connection check (which
  runs in the app's own session) are spelled out; the version is the newest released, checked
  against Mendix's release notes.

## 0.1.0 (2026-10-22)

First build step: the workspace and the safety checks.

- **Git guard** (Bash and PowerShell): read-only git passes; any change to a Mendix checkout is
  denied; forms that destroy uncommitted work are denied everywhere; every other git change
  asks. Fails closed. Ported from Titan Time's guard-git.py to Node (Python through the pyenv
  shim cost 1.4 to 1.8 s per shell call on this machine).
- **Restore point before every model write**: `git stash create` of the checkout, logged to
  `.claude/state/checkpoints.log`.
- **Error-check gate**: each write's documents are recorded before the write is sent, cleared
  only by a clean `ped_check_errors` on those documents, and the end of a turn is held while
  any remain. Subagents are held only for their own writes. Blocks once per set of documents,
  then lets the turn end with a warning.
- **Write ledger**: after each write, one line on what is unchecked and unsaved; after a failed
  write, a reminder that a timed-out write can still land. Re-stated at session start and after
  compaction.
- **Workspace auto-backup**: commits and pushes the workspace at the end of every turn, in the
  background; skips files that look like secrets or are over 5 MB; never records the Mendix
  checkout, a nested repo or its own state even if the .gitignore is missing; refuses to run in
  a Mendix checkout.
- Verified in a real headless session with the plugin loaded: a `git commit` aimed at the
  checkout was blocked and the checkout was untouched.
- **scaffold-workspace** skill and its templates.
