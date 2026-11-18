---
id: SPB-040
title: Prove restructure on nanoflows, snippets, enumerations and constants
type: task
status: in-review
priority: P2
epic: 
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-040 — Prove restructure on nanoflows, snippets, enumerations and constants

## Context

Follow-up to SPB-037 (2026-11-17). restructure.mjs (delete, rename, move) was proven on microflows, pages, folders and modules only, on 11.12.6 and 11.15.0. Josh released 2.13.0 without the other types to keep moving. Until proven, a delete or move of a nanoflow, snippet, enumeration or constant may leave references the scan doesn't know how to fix.

## Acceptance criteria

- [x] prove-restructure.mjs has cases deleting, renaming and moving a nanoflow, a snippet, an enumeration and a constant, each with a dependent that is fixed or deleted along, undone exactly.
- [x] They pass on the throwaway (11.12.6) and the Ameristar proof copy (11.15.0); any type that can't be handled is refused with a STOP and named in scripts.md.
- [x] Shipped as a mendix-agentic release.

## Notes

Gate 1 (2026-11-17), `planning/reviews/spb-040-gate-1.html`: approved. (1) A deleted enumeration still used as an attribute type, or an enumeration value / constant still used inside an expression: STOP and ask. (2) A deleted constant's run-configuration values: removed along with it. (3) A deleted snippet still on kept pages: the snippet call removed from those pages. The plan below was shown before "start" and goes ahead with these answers.

### Plan (drafted 2026-11-17, not started; Gate 1 still to run)

What reading `restructure-core.mjs` and `prove-restructure.mjs` shows:

- **Gap 1, references inside expressions.** `references()` only matches a property whose whole value is the name (or `Name.` + more). An enumeration value (`Module.Enum.Value`) or a constant (`@Module.Const`) used inside an expression string (a decision, change-variable, page condition, XPath) is missed, so a rename leaves it broken and `leftovers()` doesn't see it. This is the main code change.
- **Gap 2, takeOut has no rule for these holders:** a snippet call widget (`Pages$SnippetCallWidget`), a constant's value in a run configuration (`Settings$ConstantValue`), an enumeration attribute type. Today each one is a STOP.
- **Gap 3, error check.** MCP can't read nanoflows ("Unknown document type", tested-limits.md), so the proof's `ped_check_errors` can't check a nanoflow. It needs `mx check` (whole app) for those.
- **Gap 4, fixtures.** The proof builds only microflows. It needs a nanoflow, snippet, enumeration and constant, each made through the model service from the app's own units (and a check that `createAs` takes each type).

Steps:

1. **Gate 1 page** (`planning/reviews/spb-040-gate-1.html`). Questions: (a) deleting an enumeration used by an attribute, or a constant used in an expression: STOP (recommended) or something else; (b) a deleted constant's run-configuration values: removed along with it (recommended) or STOP; (c) a snippet call on a page whose snippet is deleted: remove the widget (recommended) or STOP.
2. **Probe** on throwaway (11.12.6) with `open-app.ps1 -App throwaway`, stashing first as SPB-037 did. For each type: can the model service create, delete, rename (`setProperty name`) and recreate it, and where references to it live (property and type names, expression strings). Write the findings into these Notes.
3. **Core changes** (`restructure-core.mjs`):
   - expression-aware matching: a qualified name found by token boundary inside a string, so `ZZ.Enum` doesn't match `ZZ.EnumOther`;
   - repoint rewrites the name inside the expression;
   - takeOut can't safely remove an expression reference: STOP;
   - new takeOut rules for the snippet call widget and the constant value (per the Gate 1 answers);
   - an enumeration attribute type stays a STOP;
   - `leftovers()` uses the same matching.
   Unit tests in `test/restructure.test.mjs` for each one.
4. **Proof cases** in `prove-restructure.mjs`: for each of nanoflow, snippet, enumeration and constant, run delete (with a dependent fixed or deleted along), rename and move across modules. Each one undone exactly. Plus refusal or STOP cases for what can't be handled. Error check: MCP where it can read the type, `mx check` for nanoflows (and as a whole-app verdict after each case). Run on throwaway, then on ameristar-proof (11.15; check its bare remote and stash first). Watch for the known MCP freeze after many error checks and split runs if needed. Evidence goes in `planning/reviews/spb-040-evidence/`.
5. **Docs:** in `scripts.md`, name the types proven and any that STOP. Also update the tested-limits.md rows and research notes (regenerate).
6. **Fresh-context review** of the diff, then release 2.14.0: version bump, CHANGELOG, tests, tag. Then evidence in Notes, `in-review`, and `finish`.

Risks: the model service may refuse to create one of the types, and then that type's move isn't possible (STOP plus scripts.md). An expression match may hit a string that only looks like the name (token boundaries plus tests guard this). Long runs may hit the Studio Pro freeze.

### Probe and build (2026-11-17 evening)

- Backups: throwaway's 65 leftover changes stashed as "backup before SPB-040 probe".
- **Probe, throwaway 11.12.6:** the model service creates, renames (`setProperty name`) and deletes a nanoflow, snippet, enumeration and constant, and adds a `Settings$ConstantValue` to a run configuration. `ped_check_errors` checks nanoflows, enumerations and constants, but refuses snippets ("No API registered for unit type 'Pages$Snippet'"). `mx check` on the open app's `.mpr` takes ~8 s and sees live changes, so it covers snippets and app settings. In the app, constants are used as `@Mod.Const` inside call arguments and HTTP header values, and enumeration values as `getKey(Mod.Enum.Value)` in log nodes. The old whole-value scan missed all of them. Snippet calls in this app are only in layouts. A copied nanoflow keeps its module's roles (CE0148 if they don't exist there).
- **Found while building:** `takeOut` spliced out a call activity or removed a button for *any* hit inside it, so a deleted enumeration used as an argument expression would have had its whole call spliced out. Now only pointer properties (`microflow`, `nanoflow`, `page`, `snippet`, `constant`, `parameter`) whose value is a bare name are taken out. Anything else is a STOP.
- **Built:** in `restructure-core.mjs`, token-aware matching outside `'...'` literals (`usesName`, `replaceName`, `usesModule`), used by the reference scan, repoint, `--replace-with`, leftovers and the module check. New takeOut rules: a snippet call widget is removed (in a layout: STOP), and a constant's run-configuration value is removed. `restructure.mjs`: move's copy repoint and the module leftover check use the same matching, and apply prints an `mx check` line when a snippet or the app settings changed. Unit tests: 18 pass (7 new).
- **Proof, throwaway 11.12.6** (`planning/reviews/spb-040-evidence/throwaway-nf-_sn-_en-_co-_stops-040.json`): ALL PASS. 12 cases: nanoflow delete with dependents (orphan along, call spliced), rename, move; snippet delete on a kept page (widget removed), rename, move; enumeration delete `--replace-with` (expression rewritten), rename, move; constant delete with a config value (removed), rename and move (expression and config value follow). Every case: expectations true, error check CLEAN (snippets: mx check only), `mx check` no new errors after apply and after undo (baseline 0), nothing left pointing at a gone name, undo exact. Stops: enumeration and constant used in an expression, and a snippet shown by a layout, all STOP. Refusals unchanged.

### Evidence (2026-11-17 night)

- **Criterion 1:** `planning/tools/prove-restructure.mjs` has 12 cases (`nf-*`, `sn-*`, `en-*`, `co-*`): delete (with a dependent fixed or deleted along), rename and move for each type, each undone exactly. Also `stops-040`. Every case now also runs `mx check` after apply and after undo, which must show no new error, and saves its evidence as soon as it finishes.
- **Criterion 2, throwaway 11.12.6, final code:** `planning/reviews/spb-040-evidence/throwaway.json` is a single run of every case. ALL PASS: 7 SPB-037 cases + 12 SPB-040 cases, 3 STOPs (enumeration and constant used in an expression, a snippet a layout shows), 3 refusals. `mx check` baseline was 0 errors and no case added one.
- **Criterion 2, ameristar-proof 11.15.0:** `planning/reviews/spb-040-evidence/ameristar-proof-<case>.json`, one file per case; all 12 pass, and `ameristar-proof-stops-040.json` has the 3 STOPs. Studio Pro 11.15 stalls on a model-service save after the first case in a session. Twice it also stalled on the first fixture module create in a fresh session (`POST /model/units (Projects$Module ZZ_RB)` >120 s, then "container not yet in the database"). So each case ran in its own session (close, discard, reopen), and the two stalled cases passed on retry. Every failure was in fixture setup or clean-up, never in a restructure step. Cause is for SPB-042.
- No type had to be refused. On 11.15, `ped_check_errors` checked snippets clean (11.12.6 refuses them; `mx check` covers that).
- **Fresh-context review:** 8 findings.
  - Fixed: (1) the `mx check` line now prints for any change to the app settings, not just a delete; (2) `--replace-with` on a constant no longer leaves two values for the replacement in one run configuration; (3) two calls in a row to a deleted flow are now a STOP instead of a splice aimed at a removed flow (this predates the ticket); (5) the proof fails if `mx` doesn't run; (7) the STOP text says `--replace-with` only works on a single-document delete; (8) proof clean-up only drops its own probe modules.
  - (4) The 11.15 evidence was incomplete at review time; it is complete now.
  - (6) Quote edge cases: documented, not changed (Mendix expressions use only `'...'`).
  - 538 tests pass.
- **Criterion 3:** released 2.14.0, commit 07c01da, tag `mendix-agentic--v2.14.0` pushed. CHANGELOG, `scripts.md`, `tested-limits.md` (error check by type), research notes (regenerated).
- Throwaway and ameristar-proof are back as found (65 and 17 earlier uncommitted changes, stashes popped).
