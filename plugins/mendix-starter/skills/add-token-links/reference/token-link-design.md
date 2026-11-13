# add-token-links: what gets built, per record type

Names use `<Mod>` for the record's module (usually `Main`), `<Rec>` for the record entity (for
example `Order`) and `<Act>` for each action the visitor may take (for example `Approve`). Shapes
come from `ped_get_schema` at build time. Everything lives in the record's business-object folder
(`<Mod>` → 5xx–8xx `<Rec>` → Flows / Pages), except the shared machinery already in Core 904.

## Why it is built this way

A row-constrained anonymous access rule cannot isolate one visitor: every anonymous session gets a
new anonymous user, so a rule like "status is awaiting approval" opens every such record to
everyone (the Titan Time exposure). So the anonymous role reads **nothing** stored. The server
checks the token, copies what the visitor may see into non-persistent objects, and re-checks the
token on every action.

## Domain model (`<Mod>`)

| Entity | Kind | Members | Access rules |
|---|---|---|---|
| `<Mod>.<Rec>Link` | Persistent, generalizes `Core.AccessLink` | `<Rec>Link_<Rec>` → `<Mod>.<Rec>` (delete links with the record); `RecipientEmail` (String 200) | **None, for every role** |
| `<Mod>.<Rec>LinkView` | Non-persistent | `Token` (String 100) plus one attribute per field the visitor may see (copies, never associations to stored data) | Anonymous: `Token` and the shown fields ReadOnly; default None |
| `<Mod>.<Rec>LinkInput` | Non-persistent, only if an action takes input | e.g. `Comment` (String 2000) | Anonymous: those members ReadWrite; default None |

`Purpose` on the link is one fixed string per action set, for example `'OrderApproval'`. A link
issued for one purpose is never accepted for another.

No association from a view object to any stored entity, no file documents, no images. A visitor
who needs a file gets it by signing in. *(Serving a file through a token-checked flow is not part
of this add-on; raise it as a separate change.)*

## Flows

Entity access is **off** in every flow below that touches stored data, and each flow checks the
token itself. Every flow is allowed for the anonymous module role and for signed-in roles that may
also follow the link. Logging names the link's id, purpose and outcome only.

- `<Mod>.SUB_<Rec>Link_Issue(<Rec>, RecipientEmail) → String`: revoke the record's open links for
  this purpose and recipient; create `<Rec>Link` with `Purpose` and `RecipientEmail`; call
  `Core.SUB_AccessLink_Issue` with `<Mod>.CONST_<Rec>LinkHours * 60`; return the raw token. The
  caller builds the URL and queues the email; the token is never stored, logged or shown.
- `<Mod>.NAV_<Rec>Link_Open(token)`: microflow URL `<rec>-link` with `token` as a search
  parameter. `Core.SUB_AccessLink_Find(token, '<Purpose>')` → cast to `<Rec>Link` → retrieve the
  record → `<Mod>.SUB_<Rec>Link_IsActionable(<Rec>)` (the record is still in the state the purpose
  needs). Any failure → `Core.LinkInvalid_View`. Success → build `<Rec>LinkView` (and
  `<Rec>LinkInput`) and open `<Mod>.<Rec>Link_View`.
- `<Mod>.ACT_<Rec>Link_<Act>(<Rec>LinkView, <Rec>LinkInput)`: find the link again from
  `View/Token` and purpose; re-check the record's state; run the **same** sub-flow staff use for
  this action (so validation and the change log apply), with the acting party recorded as the
  link's recipient; consume the link when the purpose is complete; open a done page. Any failure →
  the invalid-link page, nothing changed.
- `<Mod>.ACT_<Rec>Link_IssueForTest(<Rec>)`: Administrator only, refuses unless
  `Core.CONST_IsTestEnv` is true and the app root URL is not a production URL; issues a link to
  the administrator's own address and shows the URL on screen, so the after-F5 look can follow a
  real link. Never logged.
- `<Mod>.SUB_<Rec>Link_RevokeAll(<Rec>)`: called wherever the record leaves the actionable state
  or its recipient changes.

The invalid-link page says the same thing for unknown, expired, used and revoked links.

## Lifetime and use

- `<Mod>.CONST_<Rec>LinkHours` (default 168) in the register. Shorter is better; one week covers a
  business approval.
- Single use: a link is consumed when its purpose is complete. Opening it does not consume it, so a
  visitor can look before acting; acting once ends it.
- A new link for the same record, purpose and recipient revokes the old one.

## Pages

`<Mod>.<Rec>Link_View` (and a done page, `<Mod>.<Rec>LinkDone_View`): the project's own anonymous
layout, no Atlas classes, nothing loaded from other sites. Only the view object's fields, the
input fields and the action buttons. Page access: the anonymous module role (and signed-in roles if
they follow links too).

## Security settings

- Guest access is already on from `add-email`. Add the module role `<Mod>.Anonymous` to the
  `Anonymous` user role if the module does not have it yet; its only rights are the two pages, the
  open and action flows, and the two non-persistent entities.
- `Referrer-Policy: no-referrer` header on every environment (register row; `add-email` added it).
- `Core.AccessLink` specializations carry no rules for any role; check after every change.

## Email

One template per purpose, named `<Rec>_<Purpose>Link`, data entity `<Mod>.EmailData` (or
`Core.EmailData` if the fields fit), link field `LinkURL` =
`CommunityCommons.GetApplicationUrl()` + `/p/<rec>-link?token=` + raw token. A catalog entry with
who receives it, the trigger, the lifetime and the reference wording.

## Unit tests (Core → 995 Unit Tests)

Each creates its own record and rolls back:

- `UT_<Rec>Link_OpenValid`, `UT_<Rec>Link_ExpiredRejected`, `UT_<Rec>Link_WrongPurposeRejected`,
  `UT_<Rec>Link_ActConsumes` (a second action with the same token is rejected),
  `UT_<Rec>Link_StateChangeRejects` (the record left the actionable state; the action is rejected),
  `UT_<Rec>Link_ReissueRevokesOld`.

## Reviewer checklist (Gate 4)

- No access rule on any stored entity for the anonymous module role (any rule, constrained or not,
  is a finding).
- The view entity has no association to a stored entity and no file or image member.
- Every action flow re-finds the link from the token and re-checks the record's state before any
  change, and changes go through the same sub-flows staff use.
- No token, hash or link URL in any log message, change-log row or stored attribute other than
  `TokenHash`.
- Purpose strings are distinct per action set; lifetime comes from a registered constant.
