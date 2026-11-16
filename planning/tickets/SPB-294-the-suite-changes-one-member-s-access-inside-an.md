---
id: SPB-294
title: "The suite changes one member's access inside an existing entity access rule on its own"
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [studio-pro, security]
depends_on: []
requested_by: 
---

# SPB-294 — The suite changes one member's access inside an existing entity access rule on its own

## Context

Josh was handed manual Studio Pro steps for a Titan Time change - open Main domain model, Assignment, Access rules; in the Main.Consultant rule (own assignments) and the Main.Anonymous rule (approval link) set PreApprovedHoursPM and PreApprovedHoursCustomer to None. The suite already adds and removes whole rules over MCP (security.md, tested-limits.md) but has never tested changing one member's accessRights inside an existing rule, so sessions fall back to handing Josh steps. Untested means a session might also guess a path and silently change the wrong rule (rules combine with OR) or the wrong member.

## Acceptance criteria

- [ ] On the throwaway app (11.12.6), a Titan Time proof copy (`tt-proof`, 11.12.2) and an 11.15 app (an Ameristar proof copy), a test changes one member's `accessRights` inside an existing rule over MCP. The change reads back, every other member and rule on the entity is unchanged, and Studio Pro shows no "Entity access is out of date" error. The before and after reads are saved as evidence.
- [ ] The rule to change is found by its module roles, never by position. The member is found by its qualified attribute or association name. When the role or member matches nothing, or matches more than one thing, the session stops and asks Josh rather than guessing.
- [ ] `security.md` gets a "Changing one member's access" section with the call shape, the read-back check and the rule-finding rule. `tested-limits.md` records the result on both versions. If a version refuses the change, it says so and names the Studio Pro steps to hand Josh in its place.
- [ ] Gate 2 plans list a change to member access as an MCP step, not a step for Josh to do by hand, on the versions where the test passed.
- [ ] Released as a suite version with a CHANGELOG entry, and the plugin tests pass.

## Notes

- Example request (2026-11-16): on `Main.Assignment`, set `PreApprovedHoursPM` and `PreApprovedHoursCustomer` to None in the `Main.Consultant` rule and the `Main.Anonymous` rule.
- Already known: adding and removing whole rules works on 11.12.6 and 11.15 (`tested-limits.md`). Changing a member inside a rule has never been tried.

### Gate 1 (2026-11-16): approved, with every recommended answer

Page: `planning/reviews/spb-294-gate-1.html`.
1. The example is from Titan Time. The real change stays on its own Titan Time ticket and uses this ability once it ships.
2. If a version refuses the in-place change: remove the rule, add it back complete with the change, then compare every member with the before copy.
3. Both directions are covered. Giving access is always shown in the plan as a security change Josh approves.

Josh paused the work after the approval. Don't start until he says so; everything below is prep.

### Prep (2026-11-16, read-only)

**Versions (correction).** Titan Time is on **11.12.2**, not 11.15. So are WebCoQuote, DataConnect and Purchasing. Ameristar is 11.15.0, and the throwaway is 11.12.6. `security.md` says removing a rule did **not** take effect on 11.12.2. So on 11.12.2 the remove-and-re-add fallback (answer 2) may be unavailable, and that version matters most. Test it first.

**The example, read live from Titan Time** (port 7782, read-only). `Main.Assignment` is entity index 1 and has six rules:

| # | Roles | XPath |
|---|---|---|
| 0 | HR, TitanManager, Administrator | none |
| 1 | Consultant | `[Main.Assignment_Account = '[%CurrentUser%]']` |
| 2 | ProjectManager | via the project's PM |
| 3 | Anonymous | via an AssignmentEntry awaiting the customer |
| 4 | ProjectManager | none |
| 5 | TitanManager, Administrator | none |

Every rule has 14 member accesses. In rules 1 and 3, `PreApprovedHoursPM` is member 12 and `PreApprovedHoursCustomer` is member 13, both `ReadOnly`.

**Shapes learned.**
- Reading `/entities/N/accessRules` returns member accesses as bare `{"$Type"}`. Read `/entities/N/accessRules/R/memberAccesses` to get `attribute` (qualified) or `association`, where the field that doesn't apply is `""`, plus `accessRights`.
- `ped_read_document` takes `paths`, not `depth`, on 11.12.x.
- In the schema, `accessRights` defaults to `None`, so a `None` may read back absent. The checker must treat absent as `None`.
- Candidate call: `ped_update_document` on `DomainModels$DomainModel` `Main`, with `{"path":"/entities/1/accessRules/1/memberAccesses/12/accessRights","operation":{"type":"set","value":"None"}}`. `set` is the op `mf-build.mjs` uses for scalars. It is untested here.

**Matching is harder than "by role".** A role can sit in several rules: ProjectManager is in rules 2 and 4, and TitanManager and Administrator are in rules 0 and 5. Josh's own wording told the rules apart by what they limit ("the one limited to the consultant's own assignments"). So:
- A role in exactly one rule picks that rule.
- A role in several rules needs the rule's XPath (or a fragment of it) to choose. Without that, the session lists the candidates with their XPath and asks.
- A rule that also holds other roles changes for those roles too. Say so in the plan.

**Design (to confirm when starting).** The script is `studio-pro-authoring/scripts/member-access.mjs`. It is **read-only** (the `lib/mcp.mjs` client refuses writes), so the write still goes through the session's MCP tool and its hooks (`model-preflight`, which-app).
- `plan --entity Main.Assignment --role Main.Consultant [--xpath-has <text>] --member PreApprovedHoursPM,PreApprovedHoursCustomer --rights None`. It resolves indexes live, saves a before snapshot of all the entity's rules with every member, and prints the exact `ped_update_document` arguments. It also prints the fallback remove and add arguments. It exits non-zero on no match or an ambiguous match.
- `check --snapshot <file>` re-reads the rules live. It prints `CHANGED` for each intended difference and `UNEXPECTED` for any other one. Rules are keyed by roles plus XPath, not by index, so a re-added rule that lands at the end still compares. Exit 0 only when every intended change landed and nothing else moved.

**Files to change.** The new script and its test (`test/member-access.test.mjs`, against fixtures copied from the reads above). In `reference/security.md`, a new "Changing one member's access" section. Add rows in `reference/tested-limits.md` for each version, document the script in `reference/scripts.md`, and add a line in `gate-2-plan/SKILL.md` step 3 so the change is listed as Claude's step. Then add the `CHANGELOG.md` entry and bump `plugin.json`. Update `planning/research-notes.md` and `.html`.

**Test setup and blockers.**
- Throwaway (11.12.6, port 7796) was opened 2026-11-16 with `open-app.ps1 -App throwaway` and is still open. It has nothing written yet. The live test makes a `ZZ_MemberAccess` module with two roles, one entity, and rules on it. Josh deletes the module afterwards, because the connection has no delete. Model a `probe-member-access.mjs` on `probe-writes.mjs`.
- `tt-proof` (11.12.2, port 7782) shares 11.12.2's one MCP port setting with the real Titan Time, which is open (pid 6308). **Josh must close Titan Time** before the proof copy can be opened. `open-app.ps1` has no `tt-proof` entry yet, so add one to `apps.json`.
- 11.15: there's no Ameristar proof copy in `C:\Users\Josh\Mendix`. Make one, or ask Josh to drop the 11.15 leg, before the first criterion can tick.
