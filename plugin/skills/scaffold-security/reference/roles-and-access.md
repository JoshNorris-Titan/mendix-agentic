# Roles and access rules

Read this for step 4 and 5 of `scaffold-security`, when a new role is added, and whenever a plan
adds an entity, page or flow. Payload shapes and traps: the authoring chapter `security.md`.

## Roles

**One module role per user role.** In every module a user role needs, it gets its own module
role with the same name, and that module role maps to that user role only. Two user roles that
need the same rights still get two module roles; the duplication is the point, because rights
then diverge without untangling a shared role.

| User role | Main | Core | System |
|---|---|---|---|
| Administrator | none (no business data) | `Core.Administrator` | `System.Administrator` |
| each business role `<Role>` | `Main.<Role>` | `Core.<Role>` (own account, password change) | `System.User` |

- The theme module has no roles.
- Marketplace modules have a fixed set of roles; map only the ones a role needs. The
  one-to-one rule applies to Main and Core, not to System or Marketplace roles.
- The Administration module's roles stay mapped until Core's account pages exist (step 6b);
  then remove them from every user role (removal works on 11.15) and Josh deletes the module.

Module roles: `ped_update_document` on `Security$ModuleSecurity`, `documentName: "<Module>"`,
`add` on `/moduleRoles` with `{"$Type": "Security$ModuleRole", "name": "<Role>",
"description": "..."}` (verified 11.15.0). User roles: `Security$ProjectSecurity`,
`/userRoles`; set `moduleRoles` (qualified names) on each (unverified on 11.15).

**Who manages accounts.** Only the roles Josh named. For each: `manageAllRoles: false`,
`manageableRoles` listing exactly the roles it may grant (plain user role names),
`manageUsersWithoutRoles: false`. Default: Administrator manages every business role but not
Administrator; new administrators are made by Josh as MxAdmin.

## Access rules

Every rule on a persistent entity in Main or Core:

1. **Row constraint.** `xPathConstraint` set; a role sees only the rows it should. The only
   unconstrained rules allowed are on shared reference data, named in the plan and listed in
   `docs/security.md` under accepted exceptions.
2. **No create, no delete.** `allowCreate` and `allowDelete` stay false. Creating and deleting
   go through `ACT_`/`SUB_` flows, which run with entity access off and check the role
   themselves.
3. **`defaultMemberAccessRights: "None"`, sent explicitly.** The 11.15.0 constructor defaults it
   to `ReadWrite`, so omitting it hands out full write access. Read every rule back.
4. **Attribute-level rights.** List each attribute and association the role needs as
   `ReadOnly` or `ReadWrite`; everything else stays None.
5. **Status and system-set attributes are read-only for every role**: status enumerations,
   `ShouldChangePassword`, `IdentityProviderSubject`, dates and counters set by flows. A flow
   changes them.
6. **Personal fields** (email, phone, profile) readable only by roles whose screens show them.
7. **The change log is read-only for everyone**: no role gets `ReadWrite` on any member; rows are
   written by flows only.
8. **Add rules on their own.** An access rule inside an entity's `add` value is silently dropped
   (11.15.0). Add the entity, then each rule with its own `add` on `/entities/<i>/accessRules`.
9. **Rules combine with OR.** Never fix a too-wide rule by adding a stricter one beside it;
   remove or change the wide one (removal works on 11.15).

View entities: the same rules, because their own rules replace their sources' rules.
Non-persistent entities shown on a page: rules with only the members the page shows (they take
no XPath constraint).

## Flows and pages

- A flow called from a page, button or data source lists the module roles that use it in
  `allowedModuleRoles`; otherwise every non-admin user gets an error at runtime. Sub-flows and
  server-only flows list none.
- Pages list exactly the module roles that reach them in `allowedRoles`. Page access grants no
  data; the entity rules still apply.
- Flows act with entity access on (`applyEntityAccess`) when acting for a user. Entity access
  off only for system work and for the create/delete flows above, which then check the current
  user's role before doing anything.

## Reviewer checklist (Gate 5, security block)

Unconstrained rule not in the accepted list; create or delete right; default member right not
None; status or system-set attribute writable; change log writable; personal field readable by
a role that does not show it; user role without exactly one System role; module role shared by
two user roles; Administrator with a Main role; flow called from the client without roles;
strict mode off; level not production; guest access on without the token-link add-on.
