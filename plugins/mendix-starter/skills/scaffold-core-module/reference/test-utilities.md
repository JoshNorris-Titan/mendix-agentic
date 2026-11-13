# Test utilities (Core → 996 Test Utilities)

Read this when setting up test utilities, adding a seed scenario, or when a seed or reset flow
refuses to run.

Test utilities create **named, repeatable data for people**: Josh's manual testing and Gate 5's
look at each changed screen as each affected role. Unit tests never use them; a unit test makes
its own data and the Unit Testing module rolls it back.

## The guard: three conditions, all checked

`Core.SUB_TestData_IsAllowed` returns Boolean and logs a Warning on `Core.TestData` naming the
reason when it returns `false`:

1. `@Core.CONST_IsTestEnv` is `true` (default `False`; `True` only in the local configuration and
   in Cloud environments the register lists).
2. The app is not production: `$RootUrl` from `Core.JA_GetApplicationRootUrl` (Josh's Sitting
   A4; custom error handler; on error, not allowed) does **not** start with `@Core.CONST_ProductionUrl`, compared
   lower-case. When `CONST_ProductionUrl` is blank, only a root URL starting `http://localhost`
   or `http://127.0.0.1` is allowed.
3. Only the administrator can reach it: every `ACT_TestData_*` flow allows only the
   administrator module role (`scaffold-security` names it), and the page is visible to that role
   only.

Any one failing refuses. The switch alone is not trusted, because a mistaken Portal value would
otherwise open destructive flows in production.

Conditions 1 and 2 are decided in `Core.SUB_TestData_IsAllowedFor` (parameters `IsTestEnv`
Boolean, `RootUrl` String, `ProductionUrl` String; returns Boolean, no side effects).
`SUB_TestData_IsAllowed` reads the real values and calls it. The split is what makes the rule
testable: a unit test cannot change a constant, but it can call the decision with any values.

## Seed scenarios

One scenario per need, named for what a tester gets, not for how it is built.

| Document | What it does |
|---|---|
| `Core.ACT_TestData_Seed_<Scenario>` | Calls the guard; if refused, shows the reason and ends. Otherwise calls the `SUB_`, then shows what was created (account emails, record names). |
| `Core.SUB_TestData_Seed_<Scenario>` | Creates the data. **Idempotent**: finds before it creates (by the scenario's emails and names), so running it twice leaves one set. |
| `Core.SUB_TestData_Reset_<Scenario>` | Deletes exactly what its seed created, found the same way. Never "delete all of entity X". |
| `Core.ACT_TestData_Reset` | Guard, confirmation, then each scenario's reset in turn. Destructive: Warning log with counts. |

Seeded data is recognisable without extra attributes: accounts use
`<role>.<n>@example.invalid` (the `.invalid` domain can never receive mail), records use a
`TEST-` prefix on their name or number.

The first scenario, `OneAccountPerRole`, creates one active account per user role through the
account flow `scaffold-security` built (never by committing `System.User` directly), marked so
it skips the first-login password change. The password comes from
`@Core.CONST_TestAccountPassword`: a secret constant, blank by default, set as a private value in
the local configuration; the seed refuses when it is blank. Its value is generated into
`<workspace>/.claude/state/test-account-password` (gitignored, 32 characters) by
`scaffold-workspace`, the same way as the unit-test password, and Josh pastes it in Sitting B1.
Claude reads the same value from `MX_TEST_PASSWORD` when that is set, otherwise from the file
(`screen-demo` and Gate 5 sign in with it); it is never echoed, quoted or written anywhere else.
Data scenarios for the business
(orders in each status, and so on) are added by the tickets that need them, in the same change.

A seed that lives in Core but creates Main data makes Core depend on Main. Put a scenario's
`SUB_` in Main (`Main.SUB_TestData_Seed_<Scenario>`, same folder number in Main if it has one)
when it creates Main data, and keep the `ACT_` and guard in Core only if the page is in Core.
Prefer the whole scenario in the module whose data it creates.

**Accepted exception: the seed commits inside its loop.** `SUB_TestData_Seed_OneAccountPerRole`
loops over the user roles and calls `SUB_Account_Create`, which commits each account and its
profile. A commit in a loop is normally a reviewer finding; here it is accepted because the loop
is bounded by the number of user roles (a handful), the flow runs only on a test machine behind
the guard, and `SUB_Account_Create` must stay the one place an account is created. It is not a
security exception, so it is not listed in `docs/security.md`; the reviewer reads it here. A
scenario that creates many rows builds them in the loop and commits the lists once after it.

## The page

`Core.TestUtilities_Overview` (`996. Test Utilities/Pages`, `<Theme>.Layout_Main`): one button per
scenario plus Reset, administrator role only, and a line showing whether the guard currently
allows seeding and why. The Administrator dashboard links to it. It needs the layouts (Sitting
A9) and is built with step 6b; until then it is "parked: Sitting A9" in `work/setup.md`.

## What never happens

- No production data copied down, ever: restoring a production backup into a non-production
  environment is on the never-list.
- No seed or reset in a Cloud environment where the register says `CONST_IsTestEnv` is off.
- Unit tests never call a seed flow and never rely on seeded rows.
