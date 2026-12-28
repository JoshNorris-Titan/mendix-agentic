# Checks B and S: documents and secrets

Ported from Titan Time's `pre-commit-check` Check B, adapted to the starter's workspace (the
docs live in the workspace repo, not the Mendix checkout).

## Check B — docs the change made wrong

In a starter app, written knowledge lives in three places: the model's own `Documentation`
properties, the workspace's `docs/` (decisions and registers that outlive a ticket) and the
manual (`CLAUDE.md`, rules only). Plans in `work/plans/` describe one ticket.

### B1 — each changed element's own Documentation (first)

For every changed microflow, page, entity and enumeration: read its `Documentation`
(`ped_read_document`, or a `read` script on 11.17 / `pg_read_page`) and ask whether it still describes what the element does.
**The model wins**: when prose and logic disagree, the prose is wrong; propose the corrected
text. On 11.18 read a nanoflow or a rule like a microflow. Before 11.18 a nanoflow cannot be read over the connection: read it from the model on disk
(`studio-pro-authoring/scripts/read-unit.mjs --nanoflow <Module.Name>`; where writes don't save themselves that is the last save, so say so), otherwise list it as not checked.

### B2 — the workspace docs the change should have touched

| If the change… | Check |
|---|---|
| Added, renamed or removed a constant or scheduled event | `docs/environment-register.md` has the row, with a value per environment. **Blocker** if missing: on Cloud a missing Portal value or a disabled event fails silently. |
| Added a migration | `docs/migrations.md` has its row; Destructive marked; the wrapper's Documentation starts `DESTRUCTIVE:` when it is. |
| Changed code inside a Marketplace module | `docs/marketplace-patches.md` has the entry; every patched line has the marker comment. |
| Used a new log node | `docs/log-nodes.md` lists it. |
| Changed a status | The flow writes `Core.ChangeLog` (the reviewer checks this too; here, only whether a doc claims otherwise). |
| Changed how work is done (roles, tools, conventions) | The skill that owns it, or the project's `CLAUDE.md` when the rule is the project's own. |
| Finished what a plan described | The plan's Status is updated by the roles; nothing to delete here. |

### B3 — docs the change silently falsified

B1 catches the doc keyed to a changed element; this catches every other mention. Search the
workspace for each changed element's name:

```
grep -rn "SUB_Order_Recalculate\|Main.Order.Status" docs/ CLAUDE.md work/plans/
```

For each hit, read the sentence and **check it against the live model**, never against another
document. If it is now wrong, propose the fix (Step E). Titan Time had two plan documents
describing old behaviour (a 24-hour window that was 7 days, "no age threshold" on a flow that had
one) within a day; both would have been committed as fact.

Apply the docs rules to anything proposed: no dates in the names of lasting docs, no regenerable
dumps, one document per open question; extend an existing doc rather than adding one.

## Check S — secrets

The starter's rule: secrets never live in the model, in a run configuration or in a doc.

1. **Constants in the change set**: `ped_read_document` each (11.17: `(read (Constants$Constant Module.Name))`). A name or purpose that suggests a
   credential (key, secret, password, token, client secret) with a non-empty `defaultValue`, or
   `exposedToClient: true` on any such constant, is a **blocker**.
2. **Run configurations**: read `Settings$ProjectSettings` → the configuration settings part →
   each configuration's `constantValues`. A `Settings$SharedValue` with a real-looking secret on a
   credential constant is a **blocker**; it should be a `Settings$PrivateValue`. Exception noted,
   not blocked: `UnitTesting.RemoteApiPassword` as a shared value only if Josh chose that fallback
   (see `scaffold-verification`). Never print a value you find; name the constant and
   configuration only.
3. **Docs and files in the change**: scan added or modified workspace docs, plans and non-model
   files for credentials, tokens, passwords, connection strings and customer data. The workspace
   repo is private and auto-pushed; the checkout's repo goes to Team Server. Either way, a secret
   committed is a secret to rotate.
4. **JSON structures and test data** in the change: no real customer data or secrets in a
   snippet or a test's literals.
5. **Private values present** (SPB-125): `node "${CLAUDE_PLUGIN_ROOT}/lib/private-constants.mjs"` in the
   workspace. Exit 1 names each private constant in the active run configuration with no value on this
   machine. Studio Pro counts that as an error (CE7159), though `mx check` shows 0. It is a **blocker** where the commit goes
   through Studio Pro's Commit window (every version before 11.15.0), which the suite then stops. On 11.15.0 to 11.18.0 the
   commit goes over the connection, which commits over it: report it as a warning there. Quote its lines (they name constants, never values); Josh enters the values in Studio Pro, then
   closes and reopens it (Studio Pro stores them only at close). "note:" lines are reported, not blockers.
   Exit 2 (couldn't check) is reported as "can't tell", with the reason.
