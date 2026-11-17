# SPB-030 evidence: the JSON route, end to end on two copies (2026-11-16/17)

Practice ticket JSON-PROOF, its plan approved by Josh on the review page, run on the Titan Time copy (tt-proof,
11.12.2) and the Ameristar copy (ameristar-proof, 11.15.0) with the suite's own commands.

| File | What |
|---|---|
| `<version>-JSON-PROOF-plan.md` | The plan, with Josh's approval line (hash and time) |
| `<version>-run.log` | The suite commands' output: create, mapping, update twice, show, settings, the test flow, cleanup. The 11.12.2 log cut `create` and `show` short when written (`head`, `wc`); 11.15.0 has the full output of the same commands |
| `<version>-mx-check.txt` | `mx check` on a full copy holding the module. On 11.12.2 it ran **before** the stored `ProofResult` entity and the rebuilt flow were added |
| `11.15.0-app.log` | The runtime log read over MCP (`read_file /app-logs/app.log`); JSONPROOF lines near the end. The "Failed to synchronize demo users" warning is the copy's own and unrelated |
| `11.12.2-app-log-not-readable-over-mcp.txt` | MCP's answer on 11.12.2: no `/app-logs` route |
| `11.12.2-db-insert.txt` | The INSERT of `ProofResult` taken from the built-in database's log, `tt-proof/main/deployment/data/database/hsqldb/default/default.log`, after the run on 2026-11-16 ~19:45 local |
| `<version>-roundtrip.txt` | `prove-json-roundtrip.mjs check`: same JSON, true on both |

**Recorded in the session transcript only (no file of their own):**
- Each copy was opened with the suite's `open-app.ps1` (model token in `%LOCALAPPDATA%\mendix-agentic`).
- 11.15.0: two private constant values were set with `private-value.ps1`, and `mendix_app` `status` reported `running: true`.
- 11.12.2: `run-app.ps1 -Action start` reported "answered 200 after 40 s" for the run that made the INSERT.
- Titan Time and WebCoQuote were closed with Josh's go-ahead and reopened, with the 11.12.2 port set back to 7787 (`set-mcp-port.mjs` printed `"after":7787`).
