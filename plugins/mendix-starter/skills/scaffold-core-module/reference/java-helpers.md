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
- **It isn't:** they are Josh's (Sitting A4 to A6, `new-mendix-project/reference/manual-steps.md`). Such a connection refuses to
  create or change a Java action.
- **It is, but a create is refused:** read the action back. If it isn't there, its row goes in Sitting A as before; the other
  two are still Claude's. A timeout or an error 500 is no refusal: the action or its parameter may have landed, so read it before
  sending anything again.

Once an action's definition is there, Claude does the rest whoever made it. Never ask Josh for the code, the start or the
compile: if one of those fails, note it in `work/setup.md` as Claude's own wait and do it again in phase 7.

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

**It has `ped_create_document`.** One call each; `typeParameters` only for `JA_GetObjectKey`:

```json
{"documents": [{"documentType": "JavaActions$JavaAction", "moduleName": "Core", "documentName": "JA_GetObjectKey", "folderPath": "993. Change Log", "documentContent": {"$Type": "JavaActions$JavaAction", "name": "JA_GetObjectKey", "returnName": "ObjectKey", "returnType": {"type": "String"}, "typeParameters": ["RecordType"], "documentation": "Returns the object's id as text."}}]}
```

Then its parameter, with `ped_update_document`. Never leave `typeParameterId` out: the call answers 500 and the parameter is
there all the same, tied to nothing.

```json
{"documentType": "JavaActions$JavaAction", "documentName": "Core.JA_GetObjectKey", "operations": [{"path": "/actionParameters", "operation": {"type": "add", "value": {"$Type": "JavaActions$JavaActionParameter", "name": "Record", "type": {"type": "Object", "typeParameterId": "$id(/actionTypeParameters/0)"}}}}]}
```

Read all three back against the table, then the error check on each.

## 2. The files, by one start

The `.java` files aren't there after the create, and `compile_java` neither makes them nor passes before the first start (it stops on
other modules' files). So start the app once and stop it:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/app-run.mjs --mcp-port <port>
```

then `execute_handler` with `{"name": "mendix_app", "payload": {"action": "stop"}}`. Now
`<checkout>\javasource\core\actions\` has all three.

With Josh's own definitions, this start is the first one after they are detected.

## 3. The code

With Claude Code's own file tools:

1. Copy `../../scaffold-verification/templates/java/TestProofHandler.java` to `<checkout>\javasource\core\impl\`. The third action's
   code needs it to compile.
2. In each `.java`, put the template's block between `// BEGIN USER CODE` and `// END USER CODE`. Change nothing else.

## 4. Compile

`compile_java`, with the app stopped. **Read its text:** `Compilation succeeded.` is a pass; a failed compile isn't marked as an error,
and names the file and line. A timeout is no answer: call it again. Without `compile_java` the next run compiles.

## 5. Calls

A flow can call an action as soon as its definition exists. A type parameter takes no mapping of its own; it follows the object
given for `Record`. Every call gets the custom error handler (`error-handling-and-logging.md`).

They work when the app starts with a start-up flow that calls them. In `work/setup.md`, record who made the three, the compile's
answer, and that start.

Claude made, coded, compiled and called all three on Studio Pro 11.16.0, 11.16.1, 11.17.0,
11.17.1 and 11.18.0, the last one in a newly made app (SPB-308, SPB-316).
