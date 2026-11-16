# SPB-027 evidence: JSON structures on 11.12.6, 11.12.2 and 11.15.0 (2026-11-16)

| File | What |
|---|---|
| `11.12.6-throwaway.{json,log}` | `probe-json-structures.mjs 7796`: every MCP attempt refused |
| `11.12.2-tt-proof.{json,log}` | `probe-json-structures.mjs 7782`: every MCP attempt refused |
| `11.15.0-ameristar-proof.{json,log}` | `probe-json-structures.mjs 7790`: create and snippet change accepted; "tree-empty" is the MCP read hiding `elements`, not a missing tree (see the next file). Attempt 3's add on `/elements` refused. |
| `11.15.0-model-service-trees.json` | The three 11.15 structures read through the model service: full trees, the reference shape |
| `11.12.6-model-service-trees.json` | `JSON_Order` created on 11.12.6 through `POST /model/units` (11.15's unit with fresh `$ID`s) plus `JSON_Flat` (hand-built flat tree), read back |
| `11.12.2-model-service-trees.json` | `JSON_Order` created the same way on 11.12.2, read back |
| `11.12.6-mx-check.txt` | `mx check` on a full copy of the throwaway after the create: 0 errors |
| `11.12.2-mx-check.txt` | `mx check` on a full copy of tt-proof: 5 errors, all SPB-015's `ZZ_AccessRules` leftovers |
| `11.15.0-mx-check.txt` | `mx check` on a full copy of ameristar-proof: 0 errors |

Tree comparison (elements with `$` keys other than `$Type` removed): 11.12.6 == 11.15.0 and 11.12.2 == 11.15.0.
`ped_check_errors` on each created structure: "No errors found." on all three versions.

Caveat: the probe's own error-check line on 11.12.x passes the module name as a document name, so it reads
"not found"; the per-structure checks above were run separately with the qualified names.
