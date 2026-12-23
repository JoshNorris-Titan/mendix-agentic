# Unit tests

Read this when a change needs a unit test, or when you check which tests a change affects.
Mechanics: read Studio Pro's `microflow-unit-testing` skill first
(`read_file /skills/microflow-unit-testing/SKILL.md` and the `references/` files it names) for
the Arrange-Act-Assert structure, `UnitTesting.AssertUsingExpression` and Report Step. This
chapter holds the starter's rules and where that skill is wrong for the starter.

## Shape and placement (starter rules)

A project that isn't starter-style says where its tests go in `tests.unitFolder`
(`"<Module>/<folder path>"`), and `tests.unit: false` says it has none (then write none). The
scripts here read that setting.

- Module `Core`, folder `995. Unit Tests/<Subject>`, where `<Subject>` mirrors the top folder of
  the flow under test without its number (a flow in `500. Order` gets `995. Unit Tests/Order`).
  Match the exact folder names with `ped_list_folder`.
- Name `UT_<FlowName>_<Behaviour>`, for example `UT_SUB_Order_RecalculateTotal_SkipsCancelledLines`.
  It must start `UT_`; discovery is by name, and `UT_` is the starter's only test prefix.
- **No parameters. Returns nothing (Void).** The Mendix skill defaults to Boolean and allows a
  `UnitTestContext` parameter; the starter uses neither.
- One behaviour per test. Test the `SUB_` that holds the logic, not the `ACT_` wrapper.
- `Setup` and `TearDown` (exact names) run once per module around all of its tests.

## No blind tests

A blind test stays green whatever the flow does. Before you list a test as done, re-read it
with `ped_read_document` and confirm all three:

1. **It calls the flow under test.** It never copies the flow's logic or passes the flow's own
   literal (a cutoff, an offset, a threshold) in as a constant. Where the flow's arithmetic is
   the point, drive it with data either side of the boundary: a row that must be picked and a
   row that must not.
2. **It could go red.** Ask: if someone edited the literal in the flow, would this test fail?
   If you cannot write an assertion that would have failed against the old behaviour, do not
   write the test; say the change ships uncovered.
3. **A Report Step before every assertion.** Only the last Report Step reaches the run output;
   the assertion's failure message does not `(seen on 11.12.2; re-check)`.

And never assert inside an error handler: the assertion is swallowed and the test cannot fail.

The Mendix skill's advice to assert against a hand-computed literal (`$Order/Total = 145.00`)
is fine: the expected value is a literal, but the value under test comes from calling the flow.

## Test data

- Each test creates its own data and commits it; the module rolls it back after each test.
  Never rely on seed data or on rows already in the database.
- **Never commit an account** (`Administration.Account` or any `System.User` specialization).
  It throws an uncaught exception `(seen on 11.12.2; re-check)`. Create it without commit, or
  retrieve an existing one. This overrides the Mendix skill, whose `Setup` example creates a
  user account.
- No dependence on the clock, random values or external services.
- A Create Object's commit setting could not be changed in place; changing it meant removing
  and re-adding the activity `(seen on 11.12.2; re-check)`.

## Where the Mendix skill's workflow differs

- Its Phase 0 (check `UnitTesting` is installed) still applies: `list_modules`.
- Its Phase 2 (stop for approval of the test list) is replaced by the roles: which tests to
  write comes from the plan's definition of done.
- Ignore its "single completion line" output style; report as the role's skill says.

## Running, and reporting honestly

- The app must be running with the change in it (saved, then run). Claude starts the run
  through the Unit Testing module's remote API on localhost with the workspace script, then
  reads the local-only endpoint that gives each test's last-run time. A test whose last-run
  time did not move did not run.
- The connection's `mendix_app` handler (11.15) can start, stop and check the app. Use it only
  when the project sets `allowRunApp: true` in `.claude/mendix-project.json`; otherwise the run is Josh's.
- The Unit Testing module's safe settings are set at setup: JUnit discovery off (when on, it
  broke discovery and the suite found nothing, `(seen on 11.12.2; re-check)`), the module off
  outside test configurations, the remote API on only in the local configuration.
- Report every test as one of: run and passed (with the call and its output), shown red against
  the old behaviour, or **written but unproven**. Never leave that blank, and never call a test
  that has not run "coverage".

## A temporary check in the running app

For something only the running app can show and no unit test or real screen covers (a value stored
by an event handler, say). It is a document of its own, **never a button, menu item or other addition on an
existing page, flow or menu**: Studio Pro gives a page new internal ids on every page-tool write, so a page that
had something added and taken out again stays in the change list (SPB-276).

**In a hands-off run, make it, run it and delete it during the build, before the review**, and QA quotes the result:
Studio Pro writes the `.mpr` on every save, so after the review it makes the recorded review stale and the commit
is refused. In a session Josh drives it runs at QA.

1. **Before making it, check it can be deleted**: `restructure.mjs` (`scripts.md`, *Delete, rename and move*; the
   model service must be on), or `delete-document` on Studio Pro 11.17. If neither works here, don't make one: use a
   unit test, or list the clicks for Josh. The app must be one this session may run (`qa-tester`, step 1).
2. Note `git status --short` of the checkout.
3. **Make a flow named `ZZ_<TICKET>_Check`** in the module being checked, allowed for the module role of the user you
   will sign in as (without it: "failed for security reasons"), that does the check and shows the result in a message.
4. **Only if the check needs something on a screen**, make a page `ZZ_<TICKET>_Page` for the same role, and a flow
   `ZZ_<TICKET>_Open` that shows it. Don't count on the page's own `url`: on 11.12.6 a page made over the
   connection answered "not found" at its address, signed in or not.
5. Restart the app, sign in, and run the flow from the browser's page script (`javascript_tool`); no page needs to call it:

   ```js
   new Promise((r) => mx.data.action({ params: { actionname: "Module.ZZ_<TICKET>_Check" },
     callback: () => r("ran"), error: (e) => r("refused: " + e.message) }))
   ```

   Read the message on the screen: that is the result. Anything it stored is test data: delete it too.
6. **Delete every `ZZ_<TICKET>_` document as soon as the check has run**, pass or fail, and before anything is
   committed. `restructure.mjs plan delete` also takes along any flow or page only the deleted one used: apply it
   only when `DELETED ALONG WITH IT` names nothing but `ZZ_<TICKET>_` documents. If it names one of the ticket's own
   (new, and called by nothing else yet), stop: first take that call out of the temporary flow, then plan the delete again.
   Then `git status --short` must show what it did in step 2 (the `.mpr` may be added: Studio Pro
   writes it on every save), and `ped_find_document` (11.17: `(find-document …)`) must find nothing named `ZZ_<TICKET>_`.

Tried on 11.12.6 on the throwaway app, sign-in on. A nanoflow can't be run this way; open a temporary page that calls it.
