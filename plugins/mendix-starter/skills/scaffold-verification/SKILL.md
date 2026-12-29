---
name: scaffold-verification
description: Set up how a mendix-starter app proves its changes work, without end-to-end tests — install the Unit Testing Marketplace module with its safe settings (JUnit discovery off, off outside the local configuration, remote API local-only with a private password), add the local-only test-proof endpoint, write the first tests in Core → 995 Unit Tests, and run them with scripts/run-unit-tests.mjs. Step 8 of new-mendix-project. Also use when Josh says "set up unit tests", "install the unit testing module", "run the unit tests", or when run-unit-tests.mjs reports the API or the proof is missing.
---

# Set up verification

> **Paths.** `${CLAUDE_PLUGIN_ROOT}` below is the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds this skill's `skills/` folder), even when this file is read as plain text rather than loaded as a skill. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

Runs after `scaffold-core-module` (Core's start-up flow, constants and the test switch exist).
End-to-end tests are left out of the starter on purpose. What proves a change instead:
the error check after every write, unit tests Claude runs itself, and QA's look at each
changed screen as each affected role. The sweep before a commit is the separate
`mendix-agentic:pre-commit-check` skill; cloud log health is `mendix-agentic:check-logs`.

Read `mendix-agentic:studio-pro-authoring` (front page) first; every write below follows it.
Read the *Verification* rows from `new-mendix-project/defaults.md` and the kickoff overrides;
ask nothing.

## 1. Install the Unit Testing module

Without asking: the newest version the Platform supports, through the connection's
`install_marketplace_module` handler in `add` mode. Record the module, version and release date
in `work/setup.md`. A refused install is parked as a Sitting B6 row (Marketplace in Studio Pro).
Detail: `reference/unit-testing-module.md` → *Installing it*.

## 2. Safe settings

JUnit discovery off, module enabled only in the local configuration, remote API on only there,
runtime port local-only, the module's start-up called from `Core.ASU_Core_OnStartup`.
Detail: `reference/unit-testing-module.md` → *Settings*.

## 3. The password

The value is already in `<workspace>/.claude/state/unittest-password` (`scaffold-workspace`;
generate it the same way if the file is missing; never echo it). Add the override as a private
value; Josh pastes the value in Sitting B1.
Detail: `reference/unit-testing-module.md` → *The password*.

## 4. The test-proof endpoint

`javasource/core/impl/TestProofHandler.java` (Claude's own file) and the Java action
`Core.JA_TestProof_Register`, registered at start-up only when
`CONST_IsTestEnv` is on; answers only this machine, only with the password.
Where the connection has `compile_java`, Claude has made both already (`../scaffold-core-module/reference/java-helpers.md`; if not, now):
add the start-up call. Where that page leaves the action to Josh (no `compile_java`, or that create was refused), it is "parked: Sitting A6":
write the handler now, and once the action is detected do that page's steps 2 to 4 and add the start-up call.
Detail: `reference/test-proof-endpoint.md`.

## 5. The first tests

The harness rollback pair, the migration pair, the change log, the test-data guard, and the two Java actions of step 3 of
`scaffold-core-module`, in
`995. Unit Tests/<Subject>`. Detail: `reference/first-tests.md`.

## 6. Run them

Once the register action's code is in and B1's password is pasted, build and start the app, then run:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/app-run.mjs --mcp-port <port> --restart --wait unittests
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/run-unit-tests.mjs --mcp-port <port>
```

`app-run.mjs` confirms a fresh build, finds the real port (Studio Pro moves to 8081 when 8080 is
taken) and writes the URL to `.claude/state/app-url`, which `run-unit-tests.mjs` reads. The
runner refuses any URL that is not localhost, refuses to start while a run is in progress, waits,
then prints `FAILED`, `DID NOT RUN` and `NOT DISCOVERED` lines from the module's own records.
Quote its output as the result. Exit 0 means every test ran and passed; 3 means the run finished
but which tests ran is unproven. Before B1 the run is "parked: Sitting B1".

## Finding the tests a change affects

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/find-affected-tests.mjs --port <port> Main.SUB_Order_Recalculate Main.Order.Status --literal 12
```

Reads every test in Core → 995 over the connection and lists which mention each name (and which
contain a literal). Leads only: read each hit before judging it. Used by `pre-commit-check`.

## Josh's Studio Pro steps

From `new-mendix-project/reference/manual-steps.md`; Claude checks each itself. A6 is on it only where Claude couldn't make the action
(step 4); how it is detected without `ped_read_document` is in `../scaffold-core-module/reference/java-helpers.md`:

| Item | What | Checked by |
|---|---|---|
| A6 | Java action `Core.JA_TestProof_Register` (folder `995. Unit Tests`, no parameters, returns Boolean) | `ped_read_document` |
| B1 | Paste `UnitTesting.RemoteApiPassword` from `.claude/state/unittest-password` | the unit-test run authenticates |
| B4 | Update all widgets, only if the whole-app check flags the module's widgets | the whole-app error check (`new-mendix-project/reference/manual-steps.md` → *The whole-app error check*; `mx-check.mjs`, where that is the form, flags it as `CE0463`) |

Granting `UnitTesting.TestRunner` to the administrator is not part of setup; it is a security
change for a later plan, only if Josh wants the module's own overview page.

## Checks

Report each as **passed**, **failed**, **parked** or **not run**, with the call and what it
returned:

1. `list_modules` shows `UnitTesting` (record its version).
2. The whole-app error check is clean (parked as B4 if only the widgets are flagged). Clean is
   `No errors found.` from `ped_check_errors`, `CLEAN` from `mx-check.mjs` or `No problems found` from `(check-errors)`; each
   covers the `UnitTesting` module with the rest (`new-mendix-project/reference/manual-steps.md` →
   *The whole-app error check*).
3. Local configuration read back: `UnitTesting.Enabled` True, `FindJUnitTests` False,
   `RemoteApiEnabled` True, `RemoteApiPassword` private, `Core.CONST_IsTestEnv` True,
   `runtimePortOnlyLocal` true. No other configuration enables the module or the API.
4. After B1: the password does not appear in any tracked file of the checkout.
5. Each first test re-read: calls its flow, could go red, Report Step before every assertion.
6. `run-unit-tests.mjs --mcp-port <port>` exits 0: every test ran and passed, none undiscovered.
   Parked until the register action (A6 where it is Josh's) and B1 are done and the app has run with the change.
7. `run-unit-tests.mjs --url https://example.com` prints `REFUSED` (the localhost guard works).
8. `docs/environment-register.md` has the four `UnitTesting.*` rows.

Record each result in `work/setup.md` and carry on.
