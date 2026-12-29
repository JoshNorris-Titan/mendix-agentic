# The three Java actions

The starter needs three Java actions in `Core`. Read this right after `scaffold-model-structure`, before security is set
up and before Sitting A goes out: the app still has no errors then, so it can start, and nobody is working in Studio Pro.

| Action | Folder | Type parameter | Parameters | Returns | Code from |
|---|---|---|---|---|---|
| `Core.JA_GetApplicationRootUrl` | `998. Configuration` | none | none | String | `../templates/java/JA_GetApplicationRootUrl.java` |
| `Core.JA_GetObjectKey` | `993. Change Log` | `RecordType` | `Record`, of type parameter `RecordType` | String | `../templates/java/JA_GetObjectKey.java` |
| `Core.JA_TestProof_Register` | `995. Unit Tests` | none | none | Boolean | `../../scaffold-verification/templates/java/JA_TestProof_Register.java` |

## Who makes them

Go by the connection's own tools, not the version:

- **`compile_java` is one of them:** Claude makes all three, below. Leave A4, A5 and A6 out of Sitting A.
- **`compile_java` isn't:** all three are Josh's (Sitting A4 to A6, `new-mendix-project/reference/manual-steps.md`). Such a connection refuses to
  create or change a Java action.
- **It is, but one create is refused:** read that action back. If it isn't there, that one alone is Josh's: its row stays in
  Sitting A, it is parked in `work/setup.md`, and the create isn't sent again. The same goes for the parameter of
  `JA_GetObjectKey`: A5 then says that only the parameter is missing. A timeout or an error 500 is no refusal: the action or its
  parameter may have landed, so read it before sending anything again.

This is the one rule, for every skill that uses these actions. An action of Josh's is detected by reading its definition:
`ped_read_document` where the connection has it, elsewhere `(read (JavaActions$JavaAction Core.<name> :depth 3))`. Then Claude does
steps 2 to 4 for it, in phase 7. Never ask Josh for the code, the start or the compile: if one of those fails, note it in
`work/setup.md` as Claude's own wait and do it again in phase 7.

## 1. The definitions (Claude's)

Look for each first (resume, never restart). Then, by the connection:

**It has `lisp_run_script`.** One script each:

```lisp
(create JavaActions$JavaAction Core "998. Configuration" (JavaAction "JA_GetApplicationRootUrl" :returnName "RootUrl" :returnType (:type "String") :documentation "Returns the app's root address."))
(create JavaActions$JavaAction Core "993. Change Log" (JavaAction "JA_GetObjectKey" :returnName "ObjectKey" :returnType (:type "String") :typeParameters ("RecordType") :documentation "Returns the object's id as text."))
(create JavaActions$JavaAction Core "995. Unit Tests" (JavaAction "JA_TestProof_Register" :returnName "Registered" :returnType (:type "Boolean") :documentation "Registers the test-proof endpoint when the test switch is on."))
```

The parameter names its type parameter by the **full** id; the short id a read shows is refused. A few seconds after the
create, get it from the saved model, where it is the `$ID` of the entry in `TypeParameters`:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/read-unit.mjs Core.JA_GetObjectKey --ids
```

Then, with `<action id>` the short id of the action itself from `(read (JavaActions$JavaAction Core.JA_GetObjectKey :depth 3))`:

```lisp
(update JavaActions$JavaAction Core.JA_GetObjectKey (insert (into (id "<action id>") actionParameters) (JavaActionParameter "Record" (:type "Object" :typeParameterId "<full id>"))))
```

**It has `ped_create_document`.** One call each:

```json
{"documents": [{"documentType": "JavaActions$JavaAction", "moduleName": "Core", "documentName": "JA_GetApplicationRootUrl", "folderPath": "998. Configuration", "documentContent": {"$Type": "JavaActions$JavaAction", "name": "JA_GetApplicationRootUrl", "returnName": "RootUrl", "returnType": {"type": "String"}, "documentation": "Returns the app's root address."}}]}
```

```json
{"documents": [{"documentType": "JavaActions$JavaAction", "moduleName": "Core", "documentName": "JA_GetObjectKey", "folderPath": "993. Change Log", "documentContent": {"$Type": "JavaActions$JavaAction", "name": "JA_GetObjectKey", "returnName": "ObjectKey", "returnType": {"type": "String"}, "typeParameters": ["RecordType"], "documentation": "Returns the object's id as text."}}]}
```

```json
{"documents": [{"documentType": "JavaActions$JavaAction", "moduleName": "Core", "documentName": "JA_TestProof_Register", "folderPath": "995. Unit Tests", "documentContent": {"$Type": "JavaActions$JavaAction", "name": "JA_TestProof_Register", "returnName": "Registered", "returnType": {"type": "Boolean"}, "documentation": "Registers the test-proof endpoint when the test switch is on."}}]}
```

Then the parameter of `JA_GetObjectKey`, with `ped_update_document`. Never leave `typeParameterId` out: the call answers 500 and the parameter is
there all the same, tied to nothing.

```json
{"documentType": "JavaActions$JavaAction", "documentName": "Core.JA_GetObjectKey", "operations": [{"path": "/actionParameters", "operation": {"type": "add", "value": {"$Type": "JavaActions$JavaActionParameter", "name": "Record", "type": {"type": "Object", "typeParameterId": "$id(/actionTypeParameters/0)"}}}}]}
```

Read all three back against the table, then the error check on each.

## 2. The files, by one start

The `.java` files aren't there after the create, and `compile_java` neither makes them nor passes before the first start (it stops on
other modules' files). So start the app once and stop it, from the workspace root. An app that is running already makes no
new files, so each way stops it first.

**The connection has `execute_handler`:**

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/app-run.mjs --mcp-port <port> --restart
```

then `execute_handler` with `{"name": "mendix_app", "payload": {"action": "stop"}}`.

**It doesn't** (`app-run.mjs` would answer `NO HANDLER`): the suite's `run-app.ps1`, which presses Studio Pro's Run menu, with
`<suite>` the folder that `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" --root` prints. One at a time, each up to 7 minutes:

```
powershell -File "<suite>/skills/autonomous/scripts/run-app.ps1" -Action stop
powershell -File "<suite>/skills/autonomous/scripts/run-app.ps1" -Action start
powershell -File "<suite>/skills/autonomous/scripts/run-app.ps1" -Action stop
```

**Then look:** `<checkout>\javasource\core\actions\` must hold `JA_GetApplicationRootUrl.java`, `JA_GetObjectKey.java` and
`JA_TestProof_Register.java` (only those whose definition exists, when one is Josh's and not there yet). If one is missing,
start and stop once more. If it is still missing, stop here and note it as Claude's own wait.

## 3. The code

With Claude Code's own file tools:

1. Copy `../../scaffold-verification/templates/java/TestProofHandler.java` to `<checkout>\javasource\core\impl\`. The third action's
   code needs it to compile.
2. In each `.java`, put the template's block between `// BEGIN USER CODE` and `// END USER CODE`. Change nothing else.

## 4. Compile

`compile_java`, with the app stopped. **Read its text:** `Compilation succeeded.` is a pass; a failed compile isn't marked as an error,
and names the file and line. A timeout is no answer: call it again. Without `compile_java`, step 2's start and stop
once more is the compile: the app comes up only if the code compiles.

In `work/setup.md`, record for each action who made it, and for all of them the read-back, the compile's answer and the start.
Whether they work isn't known yet; step 5 says when it is.

## 5. Calls, and the proof that they work

A flow can call an action as soon as its definition exists. A type parameter takes no mapping of its own; it follows the object
given for `Record`. Every call gets the custom error handler (`error-handling-and-logging.md`), except in the two unit tests below,
where an error has to fail the test.

Setup itself proves each one in the unit-test run of phase 8, with no flow made for it:

| Action | Proven by |
|---|---|
| `Core.JA_GetApplicationRootUrl` | the test `UT_JA_GetApplicationRootUrl_ReturnsWebAddress` passes |
| `Core.JA_GetObjectKey` | the test `UT_JA_GetObjectKey_ReturnsOwnKeyPerObject` passes |
| `Core.JA_TestProof_Register` | `run-unit-tests.mjs` prints a `TESTS` line, not `NOT AVAILABLE` after `PROOF`: the endpoint it registers answered |

The two tests are in `../../scaffold-verification/reference/first-tests.md`. Until that run, the three are "made and compiled, not yet
proven" in `work/setup.md`.

Claude made, coded, compiled and called all three on Studio Pro 11.16.0, 11.16.1, 11.17.0,
11.17.1 and 11.18.0, the last one in a newly made app (SPB-308, SPB-316).
