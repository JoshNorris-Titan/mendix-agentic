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
   proves it, if the whole-app check still reports out-of-date entity access, park it as Josh's
   Update security step in Sitting B (the mendix-starter plugin's `new-mendix-project/reference/manual-steps.md`, for a new app).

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
then read each back.

**Trap: the two defaults differ.** On the read (element) shape `defaultMemberAccessRights`
defaults to `None`, but the constructor used when adding defaults it to `ReadWrite`. The
"omit defaults" rule would therefore hand out full write access. Always send
`"defaultMemberAccessRights": "None"` explicitly, then read the rule back and check it.

- Several rules for one role combine with OR; one loose rule opens everything.
- A non-persistent entity used only on the server needs no rules. One shown on a page does.
- **Never `None` on a non-persistent entity's member.** Studio Pro rejects it as invalid (seen on
  11.15.0: `Core.PasswordChange`). Every listed member of a non-persistent entity is `ReadOnly`
  or `ReadWrite`; a member the role must not touch belongs on a different entity, or the role
  gets no rule at all. Non-persistent rules carry no `xPathConstraint`.
- Values only flows set (paging, counts, status) are `ReadOnly` for the role, and a `DS_` flow
  that writes them runs with entity access off (`grid-tables.md`).
- A cross association to a `System` entity keeps owner `Default` (`domain-model.md`).
- View entities have their own rules, which replace the sources' rules (`view-entities-oql.md`).
- Sensitive attributes (email, phone, tokens, file contents) get `None` unless a screen needs them.

## Removing access

On 11.15.0 access can be reduced over the connection: removing a module role and removing an
access rule both took effect and read back correctly (`tested-limits.md`). On 11.12.2 they did
not; there, hand Josh the exact change to make in Studio Pro.

**Changing a rule in place** (SPB-015, `tested-limits.md` *Access rule writes on three versions*):
`set` on `/entities/N/accessRules/R/xPathConstraint`, `allowCreate` and `allowDelete` works on
11.12.2, 11.12.6 and 11.15.0. `moduleRoles` is an array: never `set`, use `remove` (index) or
`add` (a qualified role name). `set` on `defaultMemberAccessRights` and on one member's
`memberAccesses/M/accessRights` works on 11.12.6 and 11.15.0 and is **refused on 11.12.2**, as
is removing a rule or a member access; there these are Josh's Studio Pro steps (Access rules tab,
edit the rule). Never try remove-and-re-add of a member on 11.12.2: the remove is refused but the
add lands, leaving a duplicate entry. (The 11.12.2 rule removal was refused on an entity already
holding that duplicate; not repeated on a clean one.) Find the rule by its roles and XPath, never by position;
one operation per call; read every rule and member back afterwards.

- Get access right the first time anyway: write the rule complete and minimal, then read it back.
- To shrink access, remove or narrow the rule itself, then read it back.
- Never "fix" a too-wide rule by adding a stricter one beside it; rules combine with OR.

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

## Review checklist (Gate 4)

Unconstrained rule; create or delete right; default member right not None; sensitive attribute
readable; anonymous rule on stored data; page or flow called from the client without roles;
user role without a System role; strict mode off; security level not production; view entity
looser than its sources.
