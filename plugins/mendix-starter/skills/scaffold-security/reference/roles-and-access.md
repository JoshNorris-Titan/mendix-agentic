# Roles and access rules

Read this for step 4 and 5 of `scaffold-security`, when a new role is added, and whenever a plan
adds an entity, page or flow. Payload shapes and traps: the authoring chapter `security.md`.

## Roles

**One module role per user role.** In every module a user role needs, it gets its own module
role with the same name, and that module role maps to that user role only. Two user roles that
need the same rights still get two module roles; the duplication is the point, because rights
then diverge without untangling a shared role.

| User role | Main | Core | System | Atlas Core (while installed) |
|---|---|---|---|---|
| Administrator | none (no business data) | `Core.Administrator` | `System.Administrator` | `Atlas_Core.Administrator` (the template's) |
| each business role `<Role>` | `Main.<Role>` | `Core.<Role>` (own account, password change) | `System.User` | `Atlas_Core.User` |

**Business user roles are created fresh**, one `add` per role on `/userRoles` of
`Security$ProjectSecurity`, with their module roles set in the same value. A user role cannot be
renamed over the connection (`Element type does not support renaming`, 11.15.0), so the
template's `User` role is never reused: Josh deletes it in Sitting A2, and Claude checks it is
gone by reading project security.

**`Atlas_Core.User` on every business role** while Atlas Core is installed. Atlas's language
selector snippet calls `DS_Account_CurrentUser`; a role without `Atlas_Core.User` makes the app
fail to compile (seen on Ameristar Orion X, 11.15.0). It is a Marketplace role, so the
one-to-one rule does not apply to it.

- The theme module has no roles. Pages and nanoflows allow only their own module's roles, so any
  page or nanoflow the theme needs (entry, not-found, sign-in, the skip-link nanoflow) lives in
  Core, folder `905. Navigation`.
- Marketplace modules have a fixed set of roles; map only the ones a role needs. The
  one-to-one rule applies to Main and Core, not to System or Marketplace roles.
- **Clean-up order.** Step 4: create the business roles fresh, switch demo users off and remove
  every `demoUsers` entry (`project-security.md`). Sitting A2: Josh deletes the `User` role. End
  of 6b, once Core's account pages and menu replace Administration's: remove every
  `Administration.*` module role from every user role (removal over the connection works on 11.15.0; elsewhere as the
  suite's `security.md`, *Module roles on a user role*, says). Sitting B5: Josh
  deletes the Administration module. Nothing then points at `Administration.Account`.

Module roles: `ped_update_document` on `Security$ModuleSecurity`, `documentName: "<Module>"`,
`add` on `/moduleRoles` with `{"$Type": "Security$ModuleRole", "name": "<Role>",
"description": "..."}` (verified 11.15.0). User roles: `Security$ProjectSecurity`,
`/userRoles`, one `add` per call, `moduleRoles` as qualified names (seen on Ameristar Orion X,
11.15.0).

**Who manages accounts.** Only the roles the defaults name (Administrator). For each: `manageAllRoles: false`,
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
4. **Attribute-level rights, an entry for every member.** Each attribute and association the
   role needs is `ReadOnly` or `ReadWrite`; every other member is listed too, as `None`. Every
   member means the entity's own attributes, the associations it owns, owner-`Both` associations
   where it is the child, and for a specialization every inherited member (for `System.User`:
   the list in `accounts.md`). Rules that listed only the needed members left Studio Pro asking
   for Update security (11.15.0); the full list should make Sitting B3 unnecessary (unverified on
   11.15; B3 stays the fallback when the whole-app check flags it).
5. **Status and system-set attributes are read-only for every role**: status enumerations,
   `ShouldChangePassword`, `IdentityProviderSubject`, dates and counters set by flows. A flow
   changes them.
6. **Personal fields** (email, phone, profile) readable only by roles whose screens show them.
7. **The change log is read-only for everyone**: no role gets `ReadWrite` on any member; rows are
   written by flows only.
8. **Add rules on their own.** An access rule inside an entity's `add` value is silently dropped
   (11.15.0). Add the entity, then each rule with its own `add` on `/entities/<i>/accessRules`.
9. **Rules combine with OR.** Never fix a too-wide rule by adding a stricter one beside it;
   remove or change the wide one, as the suite's `access-rules.mjs plan` says for this version.

View entities: the same rules, because their own rules replace their sources' rules.
Non-persistent entities shown on a page: no XPath constraint, and **never `None`** on a member
(Studio Pro rejects it as invalid; seen on `Core.PasswordChange`, 11.15.0). List every member as
`ReadOnly` or `ReadWrite`; values only flows set (paging, counts) are `ReadOnly`, and a `DS_` flow
that writes them runs with entity access off.

## Flows and pages

- A flow called from a page, button or data source lists the module roles that use it in
  `allowedModuleRoles`; otherwise every non-admin user gets an error at runtime. Sub-flows and
  server-only flows list none.
- Pages list exactly the module roles that reach them in `allowedRoles`. Page access grants no
  data; the entity rules still apply.
- Flows act with entity access on (`applyEntityAccess`) when acting for a user. Entity access
  off only for system work, for the create/delete flows above, for flows that write members no
  role may write (a password, `ShouldChangePassword`), and for `DS_` flows that write a holder's
  read-only paging values (`TotalCount`). Each of these is gated by its allowed roles and checks
  the current user where it matters before doing anything.

## Code Reviewer checklist (security block)

Unconstrained rule not in the accepted list; create or delete right; default member right not
None; status or system-set attribute writable; change log writable; personal field readable by
a role that does not show it; user role without exactly one System role; module role shared by
two user roles; Administrator with a Main role; business role without `Atlas_Core.User` while
Atlas Core is installed; a persistent-entity rule missing a member; `None` on a non-persistent
member; a leftover `User` role or demo user; flow called from the client without roles;
strict mode off; level not production; guest access on without the token-link add-on.
