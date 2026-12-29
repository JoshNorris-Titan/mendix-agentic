---
name: new-mendix-project
description: Start a new Mendix app the mendix-starter way, unattended — from one kickoff line it resolves every setting from the defaults table, hands Josh one Studio Pro checklist near the start and one handoff at the end, and otherwise runs the setup skills (workspace, authoring check, model structure, security, Core module, theme, verification, gates) on its own, parking anything blocked instead of stopping, and ends with one report. Use when Josh says "start a new Mendix project", "set up a new app", "new-mendix-project", or "/new-mendix-project <App> — <purpose> [overrides]".
---

# New Mendix project

> **Paths.** The setup skills this one runs write `${CLAUDE_PLUGIN_ROOT}` for the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds this skill's `skills/` folder), and that holds when they are read as plain files. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

Josh kicks it off and walks away. Every setting comes from `defaults.md` unless the kickoff line
says otherwise; nothing is asked mid-run. His Studio Pro work comes in two sittings
(`reference/manual-steps.md`). Progress, decisions and anything parked live in
`work/setup.md`, so a cleared session resumes where it stopped.

## Kickoff

`/new-mendix-project <App name> — <purpose>[; overrides in plain words]`, for example
`/new-mendix-project Orion X — dispatch POC; roles Dispatcher, Driver; tz America/Denver; no helpers`.

1. Map each override phrase to a row of `defaults.md`. If a phrase maps to nothing, say once how
   it was read ("I read X as Y") and wait for Josh; that is the only question the run asks.
2. Print the resolved table in one message, then start. It goes at the top of `work/setup.md`
   as soon as step 1 has made the workspace.
3. Before Josh's part of step 1, check the newest released Studio Pro and whether it is
   installed (`scaffold-workspace` does this). Never assume a version.

Josh's only part before the run: create or download the app in Studio Pro on the named version
and accept the trust prompt (step 1 says exactly what).

**Claude can make the Mendix project (`make the project`, or when Josh asks for it).** It is off by default: only Studio Pro
makes a project on the exact version named, while Mendix makes one on its own newest. Offer it in the kickoff message, in one line;
don't wait for an answer. When he wants it, use the suite's `mendix-agentic:portal-project` ("Make a new project"): make the
workspace folder, then run these, each as a command on its own and the second one in the background (it can take many minutes),

```
cd "<Workspace>" && node "<suite>/skills/portal-access/scripts/portal.mjs" plan create --name "<App>" [--free yes]
cd "<Workspace>" && node "<suite>/skills/portal-access/scripts/portal.mjs" run <code>
```

with `<suite>` the folder that `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" --root` prints, written out: run through
`suite.mjs` it has no go-ahead from the suite's guard. It needs Josh's saved token, and `mendix-agentic` turned on in this session. Record the project's ID
in `work/setup.md` once there is one. Then his part is to open it in Studio Pro (Open App, from Mendix's server) into
`<Workspace>\<checkout>`, say yes if it offers to convert it, and accept the trust prompt. When it isn't known whether it was made, don't
run it again: tell him to look in the Portal. `NO-TOKEN`, a refusal or no suite: he makes the app himself, as above.

## The run

The main session is the **only** writer to the model: one connection, adds that land reversed
and a checker that can freeze make parallel writers unsafe. Background helpers (Agent tool,
`run_in_background`) take work that never touches the connection. Subagents cannot start
subagents, so the main session launches every helper.

| Phase | Who | What | Skill |
|---|---|---|---|
| 1 | main | Workspace, connection, project file, the two generated private values, `work/setup.md` with the resolved table; setup marked as under way (`setup-approval.mjs begin`, as soon as the workspace repo and settings exist); the model service (Studio Pro reopened once through the suite) and setup's write approval (`setup-approval.mjs start`) | `scaffold-workspace` |
| 2 | main | Connection re-test (only if `tested-limits.md` has no section for this Studio Pro version) | `studio-pro-authoring` → re-test |
| 3 | main | Modules, folders, constants switch | `scaffold-model-structure` |
| 3b | main | The three Java actions, where the connection has `compile_java`: made, the app started once, coded and compiled, so A4 to A6 stay out of Sitting A. Before security, while the app has no errors and can start. Elsewhere: nothing yet | `scaffold-core-module/reference/java-helpers.md` |
| 4 | main | Security: project settings, module and user roles, Core.Account and its access rules | `scaffold-security` (model part) |
| → | main | **Hand out Sitting A**: write `work/studio-pro-checklist.md` (without A4 to A6 where the connection has `compile_java`, but for one whose create was refused), open it in VS Code, one message to Josh. Do not wait | `reference/manual-steps.md` |
| 5 | main | Core module: settings, change log, migrations, start-up, test-data guard and seed, error handling | `scaffold-core-module` |
| 5 | helpers | Theme helper: theme files, compile and theme checks, `docs/theme.md`. Docs helper: the `docs/` registers | `scaffold-theme` (files part) |
| 6 | main | Unit Testing module, its settings, the first tests (model only) | `scaffold-verification` steps 1–5 |
| 7 | main | **Once Sitting A is detected** (each item checked as manual-steps.md says): Java user code (what 3b didn't do), `JS_FocusMain` body, entry and error pages, navigation, account and password pages (6b), test-utilities page, start-up wiring. Items still missing are parked; everything else goes on | `scaffold-theme` (model part), `scaffold-security` (pages), `scaffold-core-module` (test utilities) |
| 8 | main | Run the app (`app-run.mjs --restart`), unit tests, a browser look as the admin and one test account | `scaffold-verification` step 6, `qa-tester` habits |
| 9 | none | Environments: skipped unless the kickoff said `with environments` | `reference/environments.md` |
| 10 | main | The workspace's `CLAUDE.md` holds only project sections, and `.claude/mendix-project.json` has `conventions: "starter"`: the suite's core and house style carry the rest | step 1's template |
| → | main | **Hand out Sitting B** (`work/handoff.md`) and the final report | below |

Helpers get a brief naming the files they own, the skill section they run, and "never call the
mendix connection, never run git". The main session reviews each helper's
report and records it in `work/setup.md`; a helper's failed check is the main session's to fix.

## Rules for the whole run

- **Never stop to ask.** A blocked item is parked (`reference/manual-steps.md` → Parking;
  `studio-pro-authoring/reference/unattended-run.md` for model documents) and the run goes on.
  Stop early only when every remaining step depends on parked items, or a failed check would
  spread into later steps (a broken domain model, a security error); then say what failed and
  what fixes it.
- **Quiet.** No messages between the kickoff summary, the Sitting A handout and the final
  report. The suite's roles do not apply to setup: starting the skill approves the setup steps. For the
  suite's scripts that write through the model service (`jobs.mjs`, `restructure.mjs`), whose gate
  would otherwise wait for a ticket's approval, step 1 records that as setup's own approval: it marks the
  setup as under way while the workspace is new (`skills/autonomous/scripts/setup-approval.mjs begin`), then
  records the approval (`setup-approval.mjs start`), both through `scripts/suite.mjs`. It covers this
  app's setup only: never a hands-off run, never once ticket work starts, at most 24 hours from its
  last `start`, and never after `end`.
- **Claude runs the app.** Josh never presses F5; `allowRunApp` is true in a starter workspace.
- **Every write is checked**, and setup itself commits nothing in the checkout. The first commit comes
  after setup, in the next session, through the suite's `version-control` skill (no ask needed), or
  Josh commits it himself; never plain git.
- **Resume, never restart.** Each step finds before it creates. On a new session, read
  `work/setup.md`, `park.mjs --list`, renew setup's approval (`setup-approval.mjs start`; it refuses once
  setup has ended or ticket work has started, and where setup can't show it is under way: no mark from step 1's
  `begin` and no approval that ran out in the last 3 days), check the model service, and carry on from the first
  step not passed. If `start` refuses with "setup isn't under way here" (the setup moved to another machine or a
  clone, which never carry `.claude/state`, or a file copy in another folder, whose mark doesn't count there; it
  stopped before step 1's `begin` and was picked up more than a day later; or it was paused for more than 30 days
  since `begin` or the last `start`), don't run `begin` yourself: it refuses in a workspace that isn't evidently new. Record it in the ledger,
  park the items that need setup's approval, go on, and tell Josh in the final report that, if this really is the
  same setup, he runs the line the refusal prints (`node "<suite>/skills/autonomous/scripts/setup-approval.mjs"
  begin --josh`) from the workspace root in a terminal of his own, not through Claude (it refuses inside Claude
  Code); the next resume's `start` then succeeds. The check: `revive.mjs --model-service --dry-run` (through `scripts/suite.mjs`). It prints
  `answering: … model service answering` when Studio Pro still has it. If it would reopen Studio Pro
  (Josh may have closed and reopened it himself), run it for real only while nobody can be working in
  that Studio Pro, which the ledger says without asking anyone: Sitting A not handed out yet. Once
  Sitting A is out, never close it mid-run: the items that need the service wait (parked with that
  reason) for the final pass, which reopens it only after Josh has confirmed his Studio Pro work is saved, and
  never force-stops it (`reference/manual-steps.md` → the final pass).
- **Ledger.** After each step, its row in `work/setup.md`: passed / parked (why, and what clears
  it) / failed, with the checks' one-line results. Settings that are placeholders (roles,
  objects) go under "Rename later".

## At the end

1. **Hand out Sitting B**: write `work/handoff.md` (the fixed items plus every parked item), open
   it and the two private-value files in VS Code.
2. **Final report**, in one message:
   - each step: passed / parked / failed, from `work/setup.md`;
   - Sitting B, as a short numbered list;
   - "Before the first deploy": step 9, the Best Practice Recommender look;
   - "Rename later": the placeholder roles and objects, if defaulted;
   - the add-ons available later:
     - `mendix-starter:add-email`: when the app sends mail (welcome and set-password emails
       come with it).
     - `mendix-starter:add-token-links`: people without accounts act on one record; needs
       add-email.
     - `mendix-starter:add-sso`: single sign-on through the client's identity provider.
     - `mendix-agentic:release-runbook`: at the first release, then every release.
     - `mendix-agentic:design-options`: when a screen change needs several designs compared side
       by side (the Designer's page).
3. When Josh says Sitting B is done: the final pass in `reference/manual-steps.md` (it may ask him one
   thing first, whether his Studio Pro work is saved, before Studio Pro is closed politely; whole-app
   error check, every parked document, app run, unit tests, browser sign-in), and its result in
   `work/setup.md`. Then end setup's approval, so later model writes wait for a ticket's own:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/setup-approval.mjs end
   ```
