# The test-proof endpoint: proving which tests ran

Read this when setting the endpoint up, when `run-unit-tests.mjs` says the proof is not
available, or when a test is reported "did not run".

## Why it exists

The remote API's `tests` count can be stale for the life of a runtime, and a count never says
*which* tests ran. A test the module never discovered (wrong prefix, wrong module, JUnit
discovery on) is invisible in a green run. Titan Time answered this with an OQL query through
mxcli; the starter uses no mxcli, so the app answers it itself.

The module keeps one `UnitTesting.UnitTest` row per discovered test with its `Result` and
`LastRun`. The endpoint returns those rows. `run-unit-tests.mjs` reads them before and after a
run: a test whose `LastRun` is at or after the server time read just before the start ran in
this run; any other row **did not run**; a `UT_` microflow in the model with no row was **not
discovered**.

## Design

A Java request handler, not a published REST service: published REST services cannot be created
over the 11.15 connection (`Rest$PublishedRestService` is an unknown document type there), the
handler itself is a file Claude writes (only its one-line register action needs a definition in the model),
and Java can check the caller's real network address, which a microflow cannot.

| Piece | Where | Notes |
|---|---|---|
| `TestProofHandler.java` | `<checkout>\javasource\core\impl\` (our own file) | Template `../templates/java/TestProofHandler.java`. Ran on Ameristar Orion X (11.15.0): 17 of 17 tests proven, 200 with the password, 404 without. |
| `Core.JA_TestProof_Register` | Java action, Core → `995. Unit Tests`; no parameters; returns Boolean | Made by Claude where the connection has `compile_java`, otherwise definition by Josh (Sitting A6); user code from `../templates/java/JA_TestProof_Register.java`. |
| The call | `Core.ASU_Core_OnStartup`, after the Unit Testing start-up | Inside a decision on `@Core.CONST_IsTestEnv`; Custom error handler → Critical on `Core.Startup` → continue. |

**`GET <app>/test-proof/unit-tests`**, header `X-Test-Proof-Password: <the remote API password>`.

Answer:

```json
{"serverTime": 1761120000000,
 "tests": [{"name": "...", "result": "_3_Success", "lastRun": 1761119990000,
            "message": null, "lastStep": "Assert total"}],
 "missingMembers": []}
```

Times are epoch milliseconds from the server's clock (the client never compares its own clock).
`missingMembers` lists any of `Name`, `Result`, `LastRun`, `ResultMessage`, `LastStep` the
installed module version does not have; anything there means the module changed and the proof is
weaker until the handler is updated.

## Who can call it

Every request is refused with a bare 404 unless **all** hold, checked on every request:

1. `Core.CONST_IsTestEnv` is `true` (and the handler is only registered when it is, so in a
   Cloud environment with the switch off the path does not exist at all);
2. the caller's address is loopback and there is no `X-Forwarded-For` or `Forwarded` header
   (anything through a proxy is not this machine). Every loopback form the servlet reports is
   accepted: `127.*`, `::1`, `0:0:0:0:0:0:0:1`, bracketed or with a zone. Windows sends
   `localhost` over IPv6, and the first version, which matched only `127.*` and `::1`, answered
   404 to the runner on Ameristar Orion X until this was fixed;
3. the password header matches `UnitTesting.RemoteApiPassword`, which is non-empty only in the
   local configuration (compared in constant time).

It only reads; it never writes or starts anything. It returns test names and assertion
messages, nothing from the app's own data.

## Setting it up

Where the connection has `compile_java`, steps 1 and 2 and the code in step 4 were done with the other two Java actions
(`../../scaffold-core-module/reference/java-helpers.md`); check they are there, then steps 3 to 5.

1. Write `TestProofHandler.java` to `javasource\core\impl\` with Claude Code's file tools.
   This needs nothing from Josh.
2. The Java action definition: Core → `995. Unit Tests`, name
   `JA_TestProof_Register`, no parameters, returns Boolean. Where the page above leaves it to Josh (no `compile_java`, or that create
   was refused), it is his **Sitting A6**; until it is detected, steps 3 and 4 are "parked: Sitting A6".
3. Add the call to `Core.ASU_Core_OnStartup`, after the Unit Testing start-up (decision on the
   switch, Custom handler, Critical, continue).
4. Build the app (the suite's `studio-pro-authoring/scripts/app-run.mjs --mcp-port <p> --restart`; `run-app.ps1` where the
   connection has no `execute_handler`, as that page's step 2 gives it) so Studio
   Pro generates the action's file; paste the user code between its `BEGIN USER CODE` /
   `END USER CODE` markers; build again with `--wait unittests`.
5. Check: `run-unit-tests.mjs` prints a `TESTS` line, not `NOT AVAILABLE` after `PROOF`, and the
   endpoint answers 404 without the password header. (`/app-logs/app.log` was empty over the
   connection on 11.15.0, so the `Test-proof endpoint registered` line may not be readable.)

## If it cannot be used

`run-unit-tests.mjs --no-proof` still runs the tests and reports failures, and says which tests
ran is **unproven**. QA then reports the run as "N failures; which tests ran unproven", never
as "all passed".
