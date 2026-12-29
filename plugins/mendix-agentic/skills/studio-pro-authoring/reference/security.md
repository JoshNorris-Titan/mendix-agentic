# Security: roles, access rules, flow and page access

Read this when a change adds a module role or user role, an entity or its access rules, a flow or
page that users call, or touches project security. There is no Studio Pro skill for security;
get shapes from `ped_get_schema` (`Security$ModuleRole`, `Security$UserRole`,
`DomainModels$AccessRule`). This chapter holds the starter's rules and the traps.

## Where each piece lives

| Piece | Document | How to address it |
|---|---|---|
| Module roles | `Security$ModuleSecurity` | module singleton: `documentName: "<Module>"`, path `/moduleRoles` |
| User roles, level, strict mode, guest, demo users | `Security$ProjectSecurity` | project singleton: omit `documentName`; `/userRoles` |
| Entity access rules | `DomainModels$DomainModel` | `/entities/N/accessRules` |
| Who may run a flow | `Microflows$Microflow` | `allowedModuleRoles` (qualified names) |
| Who may open a page | `Pages$Page` | `allowedRoles` (qualified module role names) |
| FileDocument / Image access | `Security$ProjectSecurity` | `fileDocumentAccess`, `imageAccess` |

Module roles are qualified (`Main.User`); user roles are plain names (`User`). A user role needs
a `System` module role (`System.User` or `System.Administrator`) or production security fails.

## Project settings the starter expects

- `securityLevel: "CheckEverything"` (production). The schema default is `CheckNothing`, so an
  absent value on read means security is off.
- `strictMode: true` (schema default; React client and production level only). Never turn it off.
- `checkSecurity: true`. `enableGuestAccess` stays false until the email add-on is in (its welcome and set-password links are opened by someone not signed in); even then the anonymous role reads nothing stored.
- Read these at setup and after any project-security write; report any drift.

## Entity access rules

Every rule on a stored entity follows all of these:

1. **Row constraint.** `xPathConstraint` is set (see `xpath.md`). Unconstrained rules only on
   shared reference data, named in the plan.
2. **No create, no delete.** `allowCreate` and `allowDelete` stay false (their default; omit them).
   Creating and deleting go through flows that check the rules.
3. **Attribute-level rights, default None.** Set `defaultMemberAccessRights: "None"`; give each
   attribute and association the role needs `ReadOnly` or `ReadWrite`.
4. **A member access for every member, not only the ones the role needs.** The rest are listed
   with `None` (persistent entities only; see below). "Every member" means:
   - the entity's own attributes;
   - the associations it owns (it is the parent);
   - associations with owner `Both` where it is the child (e.g. `Core.AccountProfile_Account`
     on `Core.Account`);
   - for a specialization, every inherited member: for `System.User` that is its attributes
     (`Name`, `Password`, `LastLogin`, `Blocked`, `BlockedSince`, `Active`, `FailedLogins`,
     `WebServiceUser`, `IsAnonymous`) and the associations it owns (`System.UserRoles`,
     `System.User_Language`, `System.User_TimeZone`). Read the generalization's domain model
     for the current list rather than trusting this one.

   Rules that listed only the role's members left Studio Pro reporting "Entity access is out
   of date" until Josh clicked Update security in the domain model editor, which no tool can do
   (seen on 11.15.0, Ameristar Orion X). Update security fills in exactly these missing
   entries, so sending them should make it unnecessary. **Unverified on 11.15:** until a run
   proves it, if an error check (the domain model's, or the one that lists why QA's
   build refused) still reports out-of-date entity access, park it as Josh's Update security step in Sitting B (the mendix-starter plugin's `new-mendix-project/reference/manual-steps.md`, for a new app).

```json
{"path": "/entities/4/accessRules", "operation": {"type": "add", "value": {
  "$Type": "DomainModels$AccessRule", "moduleRoles": ["Main.User"],
  "defaultMemberAccessRights": "None",
  "xPathConstraint": "[Main.Order_Account = '[%CurrentUser%]']",
  "documentation": "Users see and edit their own orders.",
  "memberAccesses": [
    {"attribute": "Main.Order.OrderNumber", "accessRights": "ReadOnly"},
    {"attribute": "Main.Order.Notes", "accessRights": "ReadWrite"},
    {"association": "Main.Order_Customer", "accessRights": "ReadOnly"}]}}}
```

Shortened: a real rule carries one entry per member (rule 4), most of them `None`.

**Add rules one per call**, each with its own `add` on `/entities/N/accessRules` (a rule inside a
new entity's `add` is silently dropped; several adds to one array in one call land reversed),
then check each (*Creating and changing access rules*, below).

**Trap: the two defaults differ.** On the read (element) shape `defaultMemberAccessRights`
defaults to `None`, but the constructor used when adding defaults it to `ReadWrite`. The
"omit defaults" rule would therefore hand out full write access. Always send
`"defaultMemberAccessRights": "None"` explicitly, then read the rule back and check it.

- Several rules for one role combine with OR; one loose rule opens everything.
- A non-persistent entity used only on the server needs no rules. One shown on a page does.
- **Never `None` on a non-persistent entity's member.** Studio Pro rejects it as invalid (seen on
  11.15.0: `Core.PasswordChange`). Every listed member of a non-persistent entity is `ReadOnly`
  or `ReadWrite`; a member the role must not touch belongs on a different entity, or the role
  gets no rule at all. Non-persistent rules carry no `xPathConstraint`. Studio Pro reports both (CE0073, CE0006)
  only once project security is on, so a clean error check in an app with security off proves nothing here (11.12.6).
- Values only flows set (paging, counts, status) are `ReadOnly` for the role, and a `DS_` flow
  that writes them runs with entity access off (`grid-tables.md`).
- A cross association to a `System` entity keeps owner `Default` (`domain-model.md`).
- View entities have their own rules, which replace the sources' rules (`view-entities-oql.md`).
- Sensitive attributes (email, phone, tokens, file contents) get `None` unless a screen needs them.

## Creating and changing access rules

Use this section for **every** access rule create or change on an existing app. Sessions make
these changes themselves where the version allows them; Josh gets Studio Pro steps only where it
refuses. The per-version results are in `tested-limits.md`, *Access rule writes on three versions
(SPB-015)*; in short:

<!-- access-rules-version-table: test/access-rules.test.mjs checks each row against the helper -->
| Change (helper flag) | 11.12.4 to 11.12.9, 11.14.0 to 11.16.1 | 11.17.0 to 11.18.0 | 11.12.2, 11.12.3, 11.13.0 | Any other version |
|---|---|---|---|---|
| Add a rule (`--new-rule`) | Claude | Claude | Claude | Josh |
| Remove a rule (`--remove-rule`) | Claude | Claude | Claude | Josh |
| XPath (`--xpath`) | Claude | Claude | Claude | Josh |
| Allow create (`--create`) | Claude | Claude | Claude | Josh |
| Allow delete (`--delete`) | Claude | Claude | Claude | Josh |
| Add a role to a rule (`--add-role`) | Claude | Claude | Claude | Josh |
| Remove a role from a rule (`--remove-role`) | Claude | **Josh** | Claude | Josh |
| Default rights for new members (`--default-rights`) | Claude | Claude | Claude | Josh |
| One member's rights (`--member`) | Claude | Claude | Claude | Josh |

On 11.17.0 to 11.18.0 the helper prints one `lisp_run_script` script, not calls (`studio-pro-11.17.md`, *Security*); taking a
role off a rule has no script form there.

"11.12.2" below stands for the versions that retire: 11.12.2, 11.12.3 and 11.13.0. "Any other version" is untested (a release newer than 11.18.0, …): the helper prints Studio Pro steps for every
change there and no call.

**Before and after every rule write, run the helper** (`scripts.md`, `access-rules.mjs`):

1. `node access-rules.mjs plan --entity Mod.Entity --role Mod.Role [--xpath-is <exact> | --xpath-has <text> | --no-xpath] <change> --out <snapshot>.json`.
   It finds the rule and prints the calls to make, or the Studio Pro steps for Josh on a version
   that refuses. Make exactly the calls it prints, one `ped_update_document` operation per call.
2. `node access-rules.mjs check --snapshot <snapshot>.json`. **Exit 0 is required**: only the
   intended change landed and the error check is clean. On `UNEXPECTED` or `NOT LANDED`, stop
   and tell Josh what the check printed; don't try another write to repair it.

**Finding the rule.** By its module roles plus its XPath, never by its position in the list
(several adds in one call land reversed, and positions move). A member by its qualified name. When
no rule matches or several do (the helper exits 1 and lists them), ask Josh which one; never pick.

**Call shapes** (`DomainModels$DomainModel`, path `/entities/N/accessRules`, R = the matched rule's
index at the time of the call, M = the member's index):

- **New rule on an entity that is never stored:** `--new-rule` without `--xpath`, and `--member` naming every member.
  The helper refuses a row constraint or a member without access there. An entity it can't tell counts as stored; for a
  specialization it says to check the parent, and when that is never stored the rule is written by hand.
- **New rule:** its own `add` on `/entities/N/accessRules` with the house-style value above
  (`--new-rule` prints it, copying the member list from the entity's first rule; for an entity
  with no rules yet it builds the list from the entity's own attributes and the associations it
  owns, and refuses a specialization, whose inherited members you write by hand). **Known limits
  of that first-rule list:** an owner-`Both` association in *another* module where this entity is
  the child is not found (add those members by hand before the write); a generalization is
  recognised only on read shapes seen so far, and any generalization field it can't read is
  refused (`UNKNOWN GENERALIZATION`), so write that rule by hand. After a first rule, `check` also
  compares the landed members with the entity's own and reports any extra as `UNEXPECTED`. Row constraint, `allowCreate`/`allowDelete` false,
  `"defaultMemberAccessRights": "None"` sent explicitly, an entry for every member. Never inside a
  new entity's `add` (dropped). Only the entity's own module's roles.
- **XPath / create / delete:** `set` on `.../accessRules/R/xPathConstraint`, `.../allowCreate`,
  `.../allowDelete`. The house rules still hold: setting `allowCreate` or `allowDelete` to true,
  or an empty XPath on stored data, needs the exception named in the approved plan; the helper
  refuses them without `--exception "<reason>"` and echoes the reason.
- **Roles:** `moduleRoles` is an array. Never `set` it (refused on every version); `add` a
  qualified role name, or `remove` by index. Removing the last role leaves a rule that applies to
  no one; remove the rule instead where the version allows it.
- **Default rights / one member's rights** (11.12.2 retires instead, below): `set` on
  `.../accessRules/R/defaultMemberAccessRights` (house rule: `None`; the helper refuses anything
  else without `--exception "<reason>"`, the exception named in the approved plan) or
  `.../accessRules/R/memberAccesses/M/accessRights`.
- **Remove a rule** (11.12.2 retires instead, below; `--remove-rule`): `remove` on `/entities/N/accessRules` at R.
- **Retire a rule (11.12.2: remove rule, default rights, one member's rights; SPB-032).** 11.12.2
  refuses changing or removing those in place, and clearing a value or replacing the member entry
  is refused too. The helper prints two calls instead: `set` the rule's `xPathConstraint` to
  `[false()]` (it then matches no object), `allowCreate`/`allowDelete` to false where they are true
  (an XPath doesn't limit create), then, for a rights change, an `add` of a copy of the rule with
  the change, at the end of the list. Only on an entity known to be persistent (a non-persistent
  rule takes no XPath; a specialization's persistence isn't read) and when no retired rule with the
  same roles exists; otherwise the helper prints Josh's Studio Pro steps. Never take every role off a rule instead: a rule with no
  roles is an error ("No module role(s) selected"). The retired rule keeps its roles; the helper
  passes over it when another rule also matches (name it with `--xpath-is "[false()]"` to reach it). List it
  in the plan's *Needs Josh* as an optional tidy-up: delete the rule with XPath `[false()]` and
  those roles in Studio Pro whenever he likes; nothing depends on it. A change that alters nothing
  is refused there (`NOTHING TO CHANGE`) rather than retiring a rule for nothing, and `[false()]`
  is reserved: `--xpath` refuses it. In `check`'s output the retired original is the rule listed
  with XPath `[false()]`; the rule under the original roles + XPath is the new copy.
- **FALLBACK block** (the helper prints it under the member-rights and default-rights calls
  where the rule changes in place): remove the whole rule, then add it back with the change. Use it only
  if the in-place `set` above was refused; make both calls in order, then run `check` (exit 0).
  Never on 11.12.2, where removing a rule is refused; there the helper retires the rule (above).
- **Never** remove and re-add a member: no effect on 11.12.6 and 11.15.0, and on 11.12.2 the remove
  is refused but the add lands, leaving a duplicate entry.

**Josh's Studio Pro steps** on every untested version, for every change (11.12.2 needs none
since SPB-032: it retires instead). The helper prints them; park them in the plan's *Needs Josh*:

- *Remove a rule:* the module's Domain model, double-click the entity, Access rules tab, select the
  rule (named by its roles and XPath), Delete.
- *Change one member's rights* or *the default rights for new members:* the same tab, open the rule
  (Edit), set the member's column (None / Read / Read, Write) or "Default rights for new members",
  OK.
- *Untested version, any change* (add a rule, XPath, create/delete, roles too): the same tab, the
  rule named by roles and XPath, the exact field and value, as the helper prints them.

After Josh says a step is done, run `access-rules.mjs check` on the same snapshot (exit 0).

Giving more access (a new rule, a wider or removed XPath, more member or default rights, create or
delete allowed, a role added) is a security change Josh approves in the plan (`solution-architect`).

- Get access right the first time anyway: write the rule complete and minimal, then check it.
- To shrink access, remove or narrow the rule itself, then check it.
- Never "fix" a too-wide rule by adding a stricter one beside it; rules combine with OR.

## Module roles on a user role

**On 11.17 and 11.18** adding a module role to a user role goes over the connection, and removing one is a Studio Pro
step for Josh: `studio-pro-11.17.md`, *Security*. `security.mjs` below is unproven on both.

The connection can't reach project security, but Studio Pro's model service can (the app opened
through the suite, with an `autonomous.app` and `modelPort`). Add or remove module roles on an existing user role with:

`node <autonomous scripts>/security.mjs user-role-modules <UserRole> [--add Mod.Role,...] [--remove Mod.Role,...]`

- The user role is found by its exact name. It refuses a name that matches nothing, a module role
  that isn't in the app, an add already on the role, a remove not on it, one role both added and
  removed, and a change that leaves the role with no `System` module role. On a refusal, stop and
  tell Josh what it printed; don't guess.
- It writes the role's whole `moduleRoles` list in one `setProperty` (kept in order, adds on the
  end), then reads every user role back: the changed one must hold exactly the new list and every
  other one must be unchanged, or it exits 1 with `READ-BACK MISMATCH`.
- Proven on 11.12.2, 11.12.6 and 11.15.0 (SPB-019, `tested-limits.md`). The Administrator and
  anonymous user roles are changed like any other. Like every model write, it needs the build approved.
- Studio Pro steps for a version where it isn't proven: App Explorer → App → Security → User roles
  → the role → Edit → tick or untick the module roles → OK.

## Flows and pages

- **A new flow has no allowed roles.** That is right for sub-flows and server-only logic. A flow
  called from a page (button, data source) needs the roles that use it in `allowedModuleRoles`;
  otherwise the user gets an error at runtime, not at build.
- Allowed roles are only checked when the client calls the flow. Inside, the flow decides with
  `applyEntityAccess`: on for flows that act for a user, off only for system work, and then the
  flow must check the user's right itself.
- Pages: set `allowedRoles` to exactly the roles that reach the page. Page access does not grant
  data access; the entity rules still apply.
- Grant module roles, not user roles. Each module role should map to the user roles that need it,
  nothing broader.

## Anonymous access: only through token links

The starter has no anonymous screens. The token-link add-on is the one exception:

- The anonymous user role gets **no access rules on stored entities** at all.
- The landing flow (allowed for the anonymous role) checks the token on the server, with entity
  access off, and fills non-persistent objects for the page.
- Tokens are stored hashed, expire, and are single-purpose.

Any rule on a stored entity for an anonymous role is a finding, constrained or not.

## Review checklist (Code Reviewer)

Unconstrained rule; create or delete right; default member right not None; sensitive attribute
readable; anonymous rule on stored data; page or flow called from the client without roles;
user role without a System role; strict mode off; security level not production; view entity
looser than its sources.
