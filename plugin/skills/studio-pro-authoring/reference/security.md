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
- `checkSecurity: true`. `enableGuestAccess` stays false unless the token-link add-on is in.
- Read these at setup and after any project-security write; report any drift.

## Entity access rules

Every rule on a stored entity follows all of these:

1. **Row constraint.** `xPathConstraint` is set (see `xpath.md`). Unconstrained rules only on
   shared reference data, named in the plan.
2. **No create, no delete.** `allowCreate` and `allowDelete` stay false (their default; omit them).
   Creating and deleting go through flows that check the rules.
3. **Attribute-level rights, default None.** Set `defaultMemberAccessRights: "None"` and list each
   attribute and association the role needs as `ReadOnly` or `ReadWrite`.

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

**Trap: the two defaults differ.** On the read (element) shape `defaultMemberAccessRights`
defaults to `None`, but the constructor used when adding defaults it to `ReadWrite`. The
"omit defaults" rule would therefore hand out full write access. Always send
`"defaultMemberAccessRights": "None"` explicitly, then read the rule back and check it.

- Several rules for one role combine with OR; one loose rule opens everything.
- A non-persistent entity used only on the server needs no rules. One shown on a page does.
- View entities have their own rules, which replace the sources' rules (`view-entities-oql.md`).
- Sensitive attributes (email, phone, tokens, file contents) get `None` unless a screen needs them.

## Removing access: the one-way trap

Over MCP, access could be added but never reduced: lowering a member right, removing a role from
a rule or deleting a rule did not take effect `(seen on 11.12.2; re-check)`. Until the 11.15
re-test says otherwise:

- Get access right the first time: write the rule complete and minimal in one call.
- If access must shrink, stop and hand Josh the exact change to make in Studio Pro (entity,
  rule, member, new right). Then read it back to confirm.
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

## Review checklist (Gate 5)

Unconstrained rule; create or delete right; default member right not None; sensitive attribute
readable; anonymous rule on stored data; page or flow called from the client without roles;
user role without a System role; strict mode off; security level not production; view entity
looser than its sources.
