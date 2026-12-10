# AOX-1186 — Add a proof route label constant

**Status:** Gate 2, awaiting approval on the review page · **Updated:** 2026-12-09

## What Josh approved at Gate 1

Task (not a bug). Nothing changes for anyone using the app. A new setting is added: a short
label saying this build came through the proof route. Nothing reads it or shows it yet. It
exists so a hands-off run can show that it builds, checks and commits a small, harmless change
through the default commit route.

Gate 1 page: none (hands-off run: Gates 1 and 2 are approved together on the review page)
Auto-approve: no

## Requirements

1. `Core.CONST_ProofRouteLabel` exists: type String, default value `11.17 git route proof`,
   exposed to the client: no.
2. It sits in Core's `998. Configuration` folder, with Core's other constants (the house style's
   place for every CONST_). The ticket says "beside `CONST_BuildLabel`": that constant belongs
   to AOX-1176, which is not built yet, so it isn't in the live model; the same folder is where
   it will go.
3. Its Documentation says what it is and that nothing reads it yet (house style: explanations
   live in Documentation).
4. `docs/environment-register.md` gets one row for it in the same change (house style: every
   constant has a row): String, not secret, default `11.17 git route proof`, every Cloud
   environment `default`. The register's diff is exactly that one added row; its existing
   `Core.CONST_BuildLabel` row is left as it is. The register is a workspace file outside the app
   checkout (`ameristar/`), so it is not in the app's commit; it stays as a workspace edit and the
   Gate 6 summary names it.
5. Nothing uses it: no page, flow, role or security change.
6. The model has no errors and the app starts.
7. The change is committed and pushed to `ticket/AOX-1186` through the run's commit
   (`commit.mjs`, `autonomous.commitVia: "git"`, the route this ticket proves), and that commit's
   model changes list only `Core.CONST_ProofRouteLabel`.

## Out of scope

- Using the constant anywhere (page, flow, Java action).
- AOX-1176's `CONST_BuildLabel` (its own ticket) and the register rows for the ten older Core
  constants.
- Any security, navigation or Portal change.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| `CONST_ProofRouteLabel` (folder `998. Configuration`) | Core | constant | new |
| `docs/environment-register.md` | workspace | file | modified (one row added) |

## Security changes for Josh's approval

None.

## Approach

Read-only investigation (live model over the connection): Core has ten constants, all in
`998. Configuration` (for example `CONST_IsTestEnv`, `CONST_ProductionUrl`); none is named
`CONST_ProofRouteLabel`, and `CONST_BuildLabel` does not exist yet. One create of a
`Constants$Constant` in `Core`, folder `998. Configuration`, String type, default
`11.17 git route proof`, not exposed to the client, not excluded, with Documentation; then an
error check on it and on the project. Then the register row.

Found while investigating: the register already lists `Core.CONST_BuildLabel` (AOX-1176), but
the live model has no such constant; AOX-1176's plan is still awaiting approval. That mismatch is
AOX-1176's, out of scope here, and its row is not touched.

Where this proof copy differs from the project's `CLAUDE.md`: the app checkout is `ameristar/`
(named in `.claude/mendix-project.json`), not `main/`, and a hands-off run commits to a
`ticket/AOX-1186` branch through `commit.mjs` by git, not through Studio Pro. Both are the
hands-off run's own rules, which Josh set for runs (the autonomous skill: committing and pushing
to `ticket/<TICKET>` through `commit.mjs` only, never `main`); Claude runs no git command itself.

## Decision log

- **Decision:** Place it in Core `998. Configuration`, not wait for `CONST_BuildLabel`.
  **Why:** The ticket's "beside `CONST_BuildLabel`" names where the house style puts Core's
  constants; that constant is AOX-1176's, not yet built, and the folder it will go in is this one.
  **Alternatives:** Park until AOX-1176 is built (blocks a harmless proof on an unrelated ticket).
  **Reversibility:** Fully; a move is one step.
- **Decision:** Add the environment register row in this change.
  **Why:** House style: every constant has a row, added in the same change. The ticket says
  "nothing uses it", which is about the model, not the register.
  **Alternatives:** Leave the register alone (breaks the house-style rule Gate 4 checks).
  **Reversibility:** Fully.
- **Decision:** No unit test.
  **Why:** No logic: a constant with nothing reading it has no behaviour to test, and the house
  style forbids blind tests.
  **Alternatives:** A test asserting the default value (a blind test).
  **Reversibility:** n/a.

## How we'll know it worked

- **Claude checks:** error check clean on `Core.CONST_ProofRouteLabel` and the whole project;
  read the constant back and compare name, type, default, exposed-to-client and folder with
  Requirements 1–3; the register diff is the one row of Requirement 4; after the commit,
  `commit.mjs`'s output and the app's version-control history show the commit on
  `ticket/AOX-1186` with only `Core.CONST_ProofRouteLabel` changed (Requirement 7).
- **Claude runs:** `mx check` (Gate 5), one app start and stop (the whole-app error check);
  the existing unit tests through the remote API, all still passing. No screen changes, so no
  screen check beyond home (`roleScreens: false` in this project).
- **Needs Josh:** nothing. Optionally, after merging, nothing to set in the Portal (the default
  is the value).
- **Demo:** none: nothing a user sees changes.

## Review

**Tier:** risk surface — it is a constant (the suite counts every constant as risk surface).
**Level:** 4 — the forecast the tier calls for; the change itself is one inert constant, so the
build may record a lower level. Angles: house style (name, folder, Documentation, register row),
contract (only the listed documents changed, nothing reads the constant), no secret or client
exposure.
**Plan critique:** done (findings below)

1. *High: the commit route isn't named and the commit isn't checked; `CLAUDE.md` says commits
   go only through Studio Pro.* **Accepted, changed:** Requirement 7 and a post-commit check
   added; Approach says why the run's git commit to `ticket/AOX-1186` is the run's own rule.
2. *Medium: the register is outside the app repo, so "same change" can't mean the same commit.*
   **Accepted, changed:** Requirement 4 says it stays a workspace edit, named in the summary.
3. *Medium: the register already lists `CONST_BuildLabel`, which the model lacks.*
   **Accepted, changed:** recorded in Approach as out of scope; Requirement 4 limits the
   register diff to one added row.
4. *Medium: "critique done, findings below" with no findings.* **Accepted:** the findings are
   these, written in before the review page.
5. *Low: `CLAUDE.md` says the app is `main/` on main; the checkout is `ameristar/` on a ticket
   branch.* **Accepted, changed:** noted in Approach.

## Segments

None: one small change.

## Status

Gate 2, awaiting approval on the review page. Nothing built. Next: on approval, Phase C
(Gate 3 build).

## Approvals

- **plan** approved 2026-12-10T04:56:17.244Z on the review page · sha256 `d679523c32e9e761` · browser: SPB-086 proof run (agent, pre-approved by Josh)
