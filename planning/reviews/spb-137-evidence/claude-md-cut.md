# SPB-137: cut of Titan Time's instruction files

Sources: **M** = the old `main\CLAUDE.md` (630 lines); **U** = the mirror's old `ui\CLAUDE.md`
(297 lines, from `C:\Users\Josh\Mendix\Titan Time\ui\CLAUDE.md`). **R** = rules carried in from
Titan's retired skills (the earlier sort's must-survive list), recorded here so each has a row.
New `main\CLAUDE.md`: 249 lines. `ui\DIVERGENCES.md` unchanged (nothing sorted here describes how
the mirror differs from the app; `Core.SUB_NeedReset`'s stand-in is already C23).

Verdicts: **a** duplicates the suite (cut) · **b** Titan's own (kept) · **c** conflicts with the
suite, Titan wins (kept as override) · **d** stale (cut).

| # | Source: heading / rule | V | Where it went / suite file that covers it | Reason |
|---|---|---|---|---|
| M1 | Intro: 11.12.2 timesheet app, edited through MCP | b | New: *The app* | App facts |
| M2 | Intro: deep reference in `.ai-context/skills/` | a | `studio-pro-authoring` | Suite authoring skill replaces the mxcli-era manual (flagged) |
| M3 | Golden 1: work on main, never commit the model repo | a | `core.md` (never change git in checkout), `hooks/guard-git.mjs` | Same rule |
| M4 | Golden 1: `..\tests`, `..\ui` commit/push/PR freely | c | New: *End-to-end tests*, *The UI mirror* → Git | Suite guard asks and mirror template says ask first |
| M5 | Golden 2: author through MCP only | a | `core.md` (every change over the connection) | Same rule |
| M6 | Golden 2: mxcli writes/docker blocked by `guard-exec.sh` | b | New: *This checkout* | Hook stays (SPB-142) |
| M7 | Golden 3: read system-prompt, `ped_get_schema`, instance marker | a | `studio-pro-authoring`, `agents/model-builder.md`, `identity.marker` setting, `model-preflight` | Suite proves identity before first write |
| M8 | Golden 4: never save, never run; end state unsaved | c | New: *Saving and running* | `gate-6-verify` has Claude start/restart the app and run red proofs |
| M9 | Golden 5: disk is stale; Ctrl+S/F5 before disk reads, `oql --direct` | b | New: *Saving and running* | 11.12.2 fact (core says read live; this adds the keystrokes) |
| M10 | Golden 5: playwright never at local F5 app | b | New: *End-to-end tests* | Titan rule |
| M11 | Golden 6: gate before build; no plan gate; build is the proposal | c | New: *The gates* intro | Suite has a plan stop; Titan has none |
| M12 | Golden 7: stop after building, Gate 6 after commit | b | New: *Saving and running*, *Gate 6* | Folded in |
| M13 | Gate workflow intro, restructure history (2026-09-16, 2026-11-02) | d | Mapping now in `workflow.steps` | History, not a rule |
| M14 | Every gate: enters Gate 1, explicit approval, opt-out, questions stop, stopping is fine | a | `core.md` *How work runs*, `gate-1-understand` | Same rules |
| M15 | Standing opt-out: test-only e2e fix and `e2e-autofix` run ungated | b | New: *The gates* intro | Titan rule |
| M16 | Gate 2 replaced the plan, not the thinking: build the recommended design | c | New: *Gate 2* → Make the call | Suite asks at plan stop |
| M17 | Empty model change set: Gates 3 and 4 skipped | c | New: *Gate 3*, *Gate 4* skip lines | `gate-5-review` still reviews styling-only changes (flagged) |
| M18 | Fast lane pointer + entry/tripwire | a | `ui\CLAUDE.md` (engine), `gate-3-mirror` | Engine text has it; Titan's stricter lane is U6–U11 |
| M19 | Gate 1: invoke `gate-1` skill | a | `mendix-agentic:gate-1-understand` | Repointed |
| M20 | Gate 1: live MCP read; wider banned vocabulary | a | `gate-1-understand` (bans entity/page/microflow names, tool names) | Same rule |
| M21 | Gate 1: the person is consultant/PM/HR/Titan Manager/customer | b | New: *Gate 1* | Titan roles |
| M22 | Gate 1: bug cause belongs in Gate 2's decision log; wording reused at Gate 6 | b | New: *Gate 1* | Titan gate shape |
| M23 | Gate 2: build in `..\ui`, nothing written to the model | a | `gate-3-mirror` §3 | Same rule |
| M24 | Gate 2: SCSS edited in the checkout; name files every time | a | `gate-3-mirror` §3 (Styling), `ui\CLAUDE.md` | Same rule |
| M25 | Gate 2: bug opens with one hypothesis, evidence, disproof, confidence | c | New: *Gate 2* → decision log | Suite puts it in the plan file, which Titan doesn't stop on |
| M26 | Gate 2: prove mirror current with `sync`, not `stale` | a | `ui\CLAUDE.md` *Start with npm run sync*, `gate-3-mirror` §1 | Same rule |
| M27 | Gate 2: start mirror with `npm run dev` | a | `ui\CLAUDE.md` commands | Same |
| M28 | Gate 2: `blast` before any theme edit | b | New: *Gate 2* | Suite only asks for it in the fast lane |
| M29 | Lane A: materialize/TSX, sample data | a | `gate-3-mirror` §3 | Same |
| M30 | Lane B: overrides, drive them, before/after; spec not port; mirror is not the app | a | `gate-3-mirror` §3, `ui\CLAUDE.md` *Trust boundary* | Same |
| M31 | Out of both lanes: domain, security, navigation, scheduled events → written proposal | b | New: *Gate 2* | Titan rule (suite only has proposed-domain fixtures) |
| M32 | The decision log (Decision/Why/Alternatives/Reversibility) | c | New: *Gate 2* | Suite's decision log lives in the plan file |
| M33 | Hand him: dev URL, shots, `diff --reference`, blast, decision log, divergences, mirror `screen-demo` | c | New: *Gate 2* → Hand Josh | Suite's hand-off lacks diff/baselines; suite records the local app, Titan the mirror |
| M34 | If rejected, iterate in the mirror | a | `gate-3-mirror` §5 | Same |
| M35 | Large changes: segment and delegate, execution shape | a | `gate-2-plan` *Large changes*, `gate-4-build` | Same |
| M36 | Gate 3: approval-free; ends with decision report | a | `gate-4-build` | Same |
| M37 | Gate 3: SCSS needs no porting, name files again | b | New: *Gate 3* | Kept with the skip line |
| M38 | Gate 3: page structure only via `npm run port`; read port-procedure | a | `gate-3-mirror` *After approval*, `ui\docs\port-procedure.md` | Same |
| M39 | Gate 3: request timed out is not failure | a | `core.md` *Working in the app* | Same |
| M40 | Gate 3: never Ctrl+Z; exact revert by git checkout of `.mxunit` | a | `core.md` (undo doesn't undo; revert is Josh's step) | Revert is now Josh's step |
| M41 | Gate 3: behaviour re-implemented by hand; nanoflows via `mendix-nanoflows` | a | `gate-3-mirror`, suite `mendix-nanoflows` | Same |
| M42 | Gate 3: `flows:generate` after F5, difference = porting error | b | New: *Gate 3* | Titan check |
| M43 | Gate 3: decision report shape | a | `gate-4-build` | Same |
| M44 | Gate 3: report port mode, normalizations/W6, root-replace ledger, deviations | a | `port-procedure.md`, `gate-4-build` (deviations) | Covered |
| M45 | Gate 3: verify port with `sync`/`reconcile` after save | a | `ui\CLAUDE.md` commands | Same |
| M46 | Gate 3: stop unsaved, one-line finished message with level | a | `gate-4-build`, `core.md` | Same (unsaved in *Saving and running*) |
| M47 | Reporting while you build (`# Questions`/`# Next Steps`/one line) | a | `core.md`, `gate-4-build` | Same |
| M48 | Gate 4: ask Josh the level, level table, parallel launch | a | `gate-4-build`, `gate-5-review` | Same |
| M49 | Gate 4: every reviewer is `model-code-reviewer` | d | `mendix-agentic:model-reviewer` | Agent retired |
| M50 | Gate 4: blast-radius tiers | a | `gate-2-plan`, `gate-5-review` tier tables | Same |
| M51 | Gate 4 tiers: money paths, email types are risk surface | b | New: *Gate 4* | Titan specifics (export/invoicing) |
| M52 | Gate 4: what you hand each reviewer (flat facts, saved/unsaved, change list) | a | `gate-5-review` (flat facts, change list on <11.12.6) | Same |
| M53 | Gate 4: report findings unsoftened with verdict; fix and re-check | a | `gate-5-review` | Same |
| M54 | Gate 5: `ped_check_errors` | a | `gate-6-verify` §1 | Same |
| M55 | Gate 5: `mxcli lint` after Ctrl+S; unit tests after Ctrl+S+F5, read from DB | c | New: *Gate 5* | Suite runs the app itself; Titan's `pre-commit-check` does lint on 11.12 |
| M56 | Gate 5: model half skipped with no model document | c | New: *Gate 5* | Pairs with M17 |
| M57 | Gate 5: `pre-commit-check` find steps; tests without asking; docs Josh's pick | b | New: *Gate 5* | Titan's own `pre-commit-check` (suite's says the same) |
| M58 | Gate 5: never adds e2e specs; fix kept broken/stale spec on a fresh branch | b | New: *End-to-end tests* | Titan rule |
| M59 | Gate 5: report honestly | a | `gate-6-verify` | Same |
| M60 | Gate 6: no Jira comment | c | New: *Gate 6* | `gate-7-summary` posts to Jira when `jira` is set |
| M61 | Gate 6: wait for dev deploy via Deploy API, background poll, memory if ending | c | New: *Gate 6* step 1 | Titan's Gate 6 replaces the summary gate |
| M62 | Gate 6: key from memory, `check-logs` | a | suite `check-logs` + `cloud.subdomain` | Retired copy |
| M63 | Gate 6: evidence via `screen-demo` Dev evidence; `EVIDENCE.md`; e2e PR description | c | New: *Gate 6* steps 2–4 | Titan gate shape |
| M64 | Gate 6: `ticket-change-summary` still exists | a | `gate-7-summary` after-commit mode | Covered |
| M65 | Subagent rules: no nesting | a | `core.md` | Same |
| M66 | Subagent non-negotiables (system prompt, marker, no save, reviewers read-only, builders' docs) | a | `core.md` floor, `model-builder`, `model-reviewer`, `guard-reviewers`, `builder-scope` | Enforced by suite |
| M67 | Four channels: MCP authors; mxcli reads are last resort and stale; writes blocked | b | New: *This checkout* (mxcli line) | Titan's mxcli use |
| M68 | Four channels: e2e via `run-tests.sh`, not `mxcli playwright verify` | d | — | Historical clarification |
| M69 | Four channels: full table in `.ai-context/skills/studio-pro-mcp.md` | a | `studio-pro-authoring` | Flagged |
| M70 | Tests: separate repo, its CLAUDE.md is the manual | b | New: *End-to-end tests* | Titan |
| M71 | Tests: absolute path, `git -C` | b | New | Titan |
| M72 | Tests: commit/push/PR, branch from fetched `origin/main` | c | New | Suite guard asks on non-model repos |
| M73 | Tests: never against local F5; `e2e-local.sh`; `run-tests.sh` unguarded | b | New | Titan |
| M74 | Tests: selectors are a model contract; name every widget | a+b | `studio-pro-authoring` (name every widget); grep kept in *Model rules* | Grep is Titan's |
| M75 | Tests: failure path is a gate decision | b | New | Titan |
| M76 | Tests: not on Teamserver; `/tests/` gitignore no-op | d | — | Trivia |
| M77 | Tests: credentials in archived `FINDINGS.md` | b | New | Fact |
| M78 | UI mirror: own repo, commit freely | c | New: *The UI mirror* | Template says ask first |
| M79 | UI mirror: it is Gate 2; port with `npm run port` | b | New: *The UI mirror* → Gate numbers | Template numbering differs |
| M80 | UI mirror: trust boundary | a | `ui\CLAUDE.md` *Trust boundary* | Same |
| M81 | UI mirror: SCSS straight into checkout; `assertNotRealCheckout` | a | `gate-3-mirror`, engine | Same |
| M82 | UI mirror: `sync` first, `blast` before theme edit | a/b | Template; blast in *Gate 2* (M28) | |
| M83 | Session hygiene: one ticket per session, `/clear`, two failed corrections | a | `core.md` *Working style* | Same |
| M84 | Session hygiene: scope tight | a | `gate-2-plan` documents list | Covered by plan contract |
| M85 | Session hygiene: Studio Pro restart → re-check modules and marker | a | `model-preflight` (identity before first write) | Suite does it |
| M86 | Session hygiene: one checkout `main`; main2/main3 retired; scratch via `tt-instance.ps1` | b | New: *This checkout* | Titan |
| M87 | Communication: no raw payloads | b | New: *How to report* | Not in suite |
| M88 | Communication: name the evidence channel | a | `core.md` (say which you used) | Same |
| M89 | Skills list (studio-pro-mcp, mxcli-fallback, write-microflows, …), read one | a | `studio-pro-authoring` | Suite skill replaces; mxcli-era (flagged) |
| M90 | Skills: three hand-written Java actions | b | New: *The app* | Fact |
| M91 | Skills: removed vendor skills archive, restore to `shared/` | d | — | mxcli-era housekeeping |
| M92 | Slash commands (9) | d | suite `lint-toolkit` | Retired |
| M93 | Project map: modules, naming prefixes | b | New: *The app* | Fact |
| M94 | Project map: roles, forms login, SSO removed, Email_Connector OAuth | b | New: *The app* | Fact |
| M95 | Project map: Jira TT, site, cloudId, Atlassian MCP | a | `jira.*` settings (SPB-112), `next-ticket` | Settings |
| M96 | Project map: cloud dev URL | b | New: *The app* | Fact (also `cloud.subdomain`) |
| M97 | Host workflow: runs on Windows host beside Studio Pro | d | — | Not a rule |
| M98 | Hook `guard-git.py` | a | `hooks/guard-git.mjs` (ported from it) | Retired |
| M99 | Hook `guard-exec.sh` | b | New: *This checkout* | Stays (SPB-142) |
| M100 | Hook `pre-write-checkpoint.sh` (and "undo with Ctrl+Z") | a/d | `hooks/before-write.mjs` restore point | Retired; Ctrl+Z claim contradicts M40 |
| M101 | Hook `post-write-remind.sh` | b | New: *This checkout* | Stays (mirrored-regions warning) |
| M102 | `.mcp.json` per instance, port 7782, enable preference | a | `mcpPort`, `open-studio-pro`, `workspace-doctor` | Settings |
| M103 | Port shared with Demo App; only HTTP/log is evidence; toggle | b | New: *This checkout* | Troubleshooting fact (`reservedPorts` covers the doctor side) |
| M104 | Backup at `titan-agentic-config`, `restore.ps1` | d? | — | Cut, flagged: restore would bring retired copies back |
| U1 | Intro: mirror; Gate 2 here, Gate 3 ports | a | `ui\CLAUDE.md` (engine) | Numbering note in *The UI mirror* |
| U2 | README is manual; cite DIVERGENCES via its index; counts | b/d | New: *Gate 2* → Hand Josh | Kept the citing rule; counts stale |
| U3 | Fast lane entry and tripwire | a | Engine `ui\CLAUDE.md`, `gate-3-mirror` | Same |
| U4 | Lane 1: `blast` before edit | a | Engine fast lane step 1 | Same (repeated in Titan's list for order) |
| U5 | Lane 2: `css:verify` is the freshness check, not `sync` | a | Engine step 2 | Same (kept in list) |
| U6 | Lane 3: `shot` + `diff --reference --reached-by`, `VERDICT-THEME` | c | New: *Styling fast lane* | Engine/suite: "No screenshot comparison" |
| U7 | Lane 4: one human look, moved pages first | c | New | Same conflict |
| U8 | Lane 5: name SCSS files once | a | Engine step 3 | Same (kept in list) |
| U9 | Lane 6: after F5 update references, commit baselines | c | New | Suite has no baselines step |
| U10 | Lane 7: never `seed:all --force` | a | Engine *Building pages* | Same |
| U11 | What the lane drops; Gate 6 dev evidence still applies | c | New | Titan's gate names; Gate 6 kept |
| U12 | Risk the lane accepts | b | Folded into Gate 4 skip line | Rationale |
| U13 | Git: own repo, commit/push freely to main, no PR per segment | c | New: *The UI mirror* → Git | Engine says ask first |
| U14 | Git: destructive forms blocked | a | `core.md` floor | Same |
| U15 | Never write to the model except `npm run port`; `assertNotRealCheckout` | a | Engine *Git* | Same |
| U16 | Start with `sync`; exceptions | a | Engine, `gate-3-mirror` | Same |
| U17 | `sync` verdicts | a | Engine | Same |
| U18 | Don't use `stale` alone | a | Engine (sync is the check) | Covered |
| U19 | Two clocks (save/build) | a+c | Engine *Start with npm run sync*; 11.12 note in *The UI mirror* | Engine describes 11.15 self-save |
| U20 | `fixtures/SOURCE.md` is hand-written | a | `ui\README.md` (sync cross-checks it) | Engine does it |
| U21 | Commands table | a | Engine commands table | Same |
| U22 | Commands: timings for `check`, `gate`, `nightly`, `verify` | d | — | Measurements stale (the file itself says so) |
| U23 | URLs (`?role`, `?user`, `?case`, `?render`) | a | Engine commands, `ui\README.md` | Same |
| U24 | Design loop (Josh's 2026-09-21 instruction) | a | `gate-3-mirror` *The design loop* | Same |
| U25 | Don't delegate an iteration (measurements) | a | `gate-3-mirror` (no subagents in the loop) | Same |
| U26 | Say when a request is not an iteration | a | `gate-3-mirror` | Same |
| U27 | Cleanup pass once settled: `check`, lint, baselines, decision log, DIVERGENCES, commit | c | New: *Gate 2* last bullet | Suite's step 4 lacks `check` and baselines |
| U28 | Heavy verification in background after Gate 2 approval; one run; oracle never beside a port; skip steps | b | New: *The UI mirror* | Titan |
| U29 | Layout flex/grid; Titan classes; Mendix containers only when needed | a+b | Engine *Building pages*; Titan classes kept | |
| U30 | Tables hand-built; `Main.Report_OnProject`; `css-grid-tables.md`; rebuild existing DG2 | a+b | Engine; Titan reference kept | |
| U31 | Lane A details, EDITED classification, P7 history | a/d | `gate-3-mirror`; history cut | |
| U32 | Styling into checkout SCSS | a | `gate-3-mirror` | Same |
| U33 | Lane B: overrides, never edit generated flows | a | `gate-3-mirror` | Same |
| U34 | Hazard 1: `seed:all` regenerates TSX | a | Engine | Same |
| U35 | Hazard 2: PENDING exits 0, six cases | a | Engine sync verdicts, `ui\README.md` | Engine detail |
| U36 | What the mirror is not; navigation/popups; `SUB_NeedReset` stand-in | a | Engine *Trust boundary*; DIVERGENCES C2, C6, C23 | Already registered |
| U37 | Prove behaviour in the app | a | Engine *Trust boundary* | Same |
| U38 | Setup: Node 22.22, Mendix 11.12.2 install | a | `ui\README.md`, `.nvmrc`, engine | Engine setup |
| U39 | Playwright only at the mirror's dev server | b | New: *The UI mirror* last bullet | Titan |
| R1 | `.claude\` and `CLAUDE.md` in the checkout on purpose (model-code-review Lane 3) | c | New: *This checkout* | Doctor and reviewer flag them |
| R2 | Release-notes videos from cloud dev only (deployment-summary) | b | New: *Release notes* | Titan |
| R3 | Migrations recorded by ticket in `docs/reference` (deployment-summary) | b | New: *Docs* | Titan |
| R4 | Docs map; delete a finished plan (pre-commit-check B2, `docs/README.md`) | b | New: *Docs* | Titan |
| R5 | One `UnitTestContext` parameter allowed (pre-commit-check D2) | c | New: *Model rules* | Suite allows none |
| R6 | Week vs invoice-month (model-code-review) | b | New: *Model rules* | Titan |
| R7 | Export/invoicing and email types are risk (model-code-review) | b | New: *Gate 4* | Titan |
| R8 | Anonymous `AssignmentAttachment_AssignmentEntry` grant (model-code-review, create-entity) | c | New: *Model rules* | Suite reviewer: any anonymous rule on a stored entity is a finding |
| R9 | Snippet history and fold-and-register (snippet command) | b | New: *Model rules* | Titan |
| R10 | Mirror ports 5173/5174 (screen-demo) | b | New: *The UI mirror* | Titan |
| R11 | Lanes screen demos skip (screen-demo) | b | New: *Gate 2* → Hand Josh | Titan |
| R12 | e2e selector grep when a widget changes (model-code-review Tier 1) | b | New: *Model rules* | Titan |
| R13 | Check e2e runs when Development is down, ~05:55–07:30 UTC (check-logs) | b | New: *End-to-end tests* | Titan |
| R14 | Email catalog at `docs/reference/EMAIL-CATALOG.md` | c | New: *Docs* | Suite reviewer expects `docs/email-catalog.md` |

**Counts (157 rows: 104 from M, 39 from U, 14 carried from retired skills):** a 71 · b 44 ·
c 25 · d 9 (incl. M104, flagged) · mixed 8 (a+b 3, a/d 2, a/b 1, a+c 1, b/d 1).

## Flagged as unsure

1. **`workflow.steps` maps `plan` to "Gate 1" without `workflow.skip: ["plan"]`.** The suite then
   runs `gate-2-plan` (a plan file, a critic and an approval stop) under the name Gate 1. Titan has
   no plan stop, so the settings probably want `"skip": ["plan"]`. I kept the mapping as told and
   wrote the rule ("no plan stop") in the file.
2. **Styling-only changes skip review (M17, M56).** Titan skips Gates 3–4 when no model document
   changed; the suite's `gate-5-review` reviews a styling-only change at level 1–2. Kept Titan's
   rule as an override; Josh may prefer the suite's.
3. **"Claude never runs" (M8).** Kept for sessions Josh drives, but it removes `gate-6-verify`'s
   red-proof step and Claude-run unit tests. `allowRunApp` is false already; hands-off runs do run
   the app. Check that's the intent.
4. **`.ai-context/skills/` (M2, M69, M89).** It exists in the real workspace (gitignored, not in the
   proof clone) and the doctor lists `.ai-context` as a stray. Cut all pointers to it; its mxcli
   domain guidance (snippets, call graph via `mxcli-fallback`) is no longer referenced anywhere.
5. **`titan-agentic-config` / `restore.ps1` (M104).** Cut: restoring that backup would bring back
   retired hooks, agents and commands. The e2e credentials pointer into its archive is kept.
6. **Gate 6 vs `cloud-dev-proof`.** Titan's dev-evidence gate overlaps the suite's
   `cloud-dev-proof` (`cloud.proofOnDev`). Left as Titan's own Gate 6 using Titan's `screen-demo`;
   when SPB-128 ships, Gate 6 might become `cloud-dev-proof` plus "no Jira comment".
7. **Email types.** The old reviewer said subject/body rows live per environment in the database;
   `docs/README.md` says the wording is in `resources/email-templates/*.xml`, synced at startup.
   I kept only "email types are risk surface" and the catalog path.
8. **M33/M57 skill names.** Titan's `screen-demo` and `pre-commit-check` share names with the
   suite's `mendix-agentic:` skills; the file says the bare name means Titan's copy. Worth checking
   that the suite's gates don't load theirs instead.
9. **M103 port note** kept though `open-studio-pro` and `reservedPorts` may cover it fully.
