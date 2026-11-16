# SPB-027 evidence: JSON structures on 11.12.6, 11.12.2 and 11.15.0 (2026-11-16)

The authoritative run is the second one (after the no-context review). Each version was probed with
`probe-json-structures.mjs <port> --app <name> --dir <folder> --keep`, then `mx check` ran on a full copy of the app
folder while the structures were still in it, then `--clean` removed them. The 11.12.6 and 11.15.0 runs came before the 10 s module lookup was added (their logs
have no `moduleLookupTries`); the script is otherwise the same for all three.

| File | What |
|---|---|
| `<version>-<app>.json` | Full probe log: per attempt the calls and replies (the model-service `POST /model/units` request body and reply included), the MCP read-back and whether it showed `elements`, the model-service unit as read back, the expected tree, the per-document `ped_check_errors` call and reply, and the unit file on disk (path, size, time) |
| `<version>-<app>.log` | The probe's console output |
| `<version>-mx-check.txt` | `mx check` on the full copy. The header names the `JSON_OrderMs` unit id, lists its `.mxunit` file in the copy, and counts its name inside that file, so the structure is shown to be present when the check ran |
| `<version>-<app>-clean.json` | The `--clean` run: every delete's status, and `moduleLeft: false` from `list_modules` |
| `run1-superseded/` | The first run. Kept for history only: its probe checked errors with the module name (always "not found" on 11.12.x) and expected camelCase trees. Its claims are replaced by the files above |

Versions and apps: 11.12.6 = `throwaway` (port 7796), 11.12.2 = `tt-proof` (7782), 11.15.0 = `ameristar-proof` (7790).

On 11.12.2 the first try of the second run was BLOCKED: the module MCP had just created was not yet visible to the
model service. The probe now looks it up for up to 10 s (`moduleLookupTries: "found"` in the log). The blocked
try's mx check, run with no structure present, was overwritten by the successful one.
