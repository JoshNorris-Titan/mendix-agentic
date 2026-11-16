# PUR — List memory cleanup, round 3 (non-looping retrieves)

## Context
Follow-up to `plans/PUR-list-memory-cleanup.md` (round 1) and
`plans/PUR-list-memory-cleanup-round2.md` (round 2), both verified applied. Round 2's sweep
covered every loop-containing microflow in `PurchaseApprovals` (57 total). This round widens
the net to **non-looping microflows that still retrieve a list and hold it unnecessarily** —
a retrieve doesn't need a loop to sit in memory longer than it needs to.

## Round 2 verification (done via `mxcli describe microflow`, catalog refreshed first)
All 6 primary findings confirmed correctly fixed: `ACT_CreateDCPurchaseOrder`,
`ACT_PersistEmployee`, `ACT_PersistPlant`, `ACT_UpdateRequestGRIRStatus`,
`SUB_UpdateEmailsBeforeSend`, `DS_GetMyOrganization` (this one also got a bonus clear on
`$EmployeeList_Level2` beyond what was asked). The two optional/low-priority round-2 items
(`SUB_CreatePurchaseOrderItem`'s dead `$PurchaseOrderItem_Commit` parameter,
`SUB_CreateDCPurchaseOrderHeader`'s dead accumulator lists) remain open — still optional, not
re-included here.

## New findings — confirmed via direct `mxcli describe microflow` inspection

### 1. `PurchaseApprovals.DS_GetAllUnassignedRequests` (folder `User/Common/Flows`)
### 2. `PurchaseApprovals.DS_GetRequestsForUser` (folder `User/Manager/Flows/BuildManagerHelper`)
Same bug, same shape, in both (this is the same pattern already fixed in
`DS_GetRequestsByItemStatus` in round 1 — these two were missed because round 1 only checked
the top-40-by-retrieve-count list, not the full set). Both retrieve `$RequestList` **org-wide**
by item status (unbounded by requester/approver) *before* branching, then:
- Branch 1 (`PendingApproval` status): filters `$RequestList` into
  `$RequestList_Account_FirstApprover`/`_Account_Reviewer` and returns the filtered copy —
  the original unfiltered `$RequestList` is dead weight from that point on.
- Branch 2 (`CorporatePurchasingReview` status): same shape, different filter.
- Branch 3 (else): returns a brand-new empty list — **`$RequestList` was retrieved but never
  used at all** on this path, and isn't cleared either.

Because the retrieve happens before the branch, `$RequestList` can't be cleared once before
the `if` (branches 1 and 2 still need it inside their filter) — it has to be cleared inside
each of the three branches, right before that branch's `return`.

- **Fix (both microflows, both files):** add `clear $RequestList;` as the last activity in
  each of the three branches, immediately before that branch's `return` statement.

### 3. `PurchaseApprovals.SUB_GetEmployeeHiearchyLevel1` (folder `OrganizationalHierarchy/Flows/GetEmployees`)
Retrieves `$EmployeeList_Level1` — **every employee org-wide with `HasSubordinates = true`**
(i.e. every manager in the company, non-trivial at any real org size). Builds
`$EmployeeList_Return` from two filtered subsets of it (`$EmployeeList_SameSupervisor`,
`$EmployeeList_NoSupervisor`) and returns `$EmployeeList_Return`. `$EmployeeList_Level1` is
dead after the second filter but never cleared.
- **Fix:** add `clear $EmployeeList_Level1;` right before `return $EmployeeList_Return;`.

### 4. `PurchaseApprovals.CalculateDashboardData` (folder `User/Requestor/Flows`) — lower priority
Data source microflow for the "My Requests" dashboard tiles — runs on every page load.
Retrieves `$PurchaseRequestList` (all requests for the current user — bounded per-user, so
smaller scale than the other findings, but re-runs frequently), then does 6x
`filter(...)` + `count(...)` pairs against it (one per status) to populate
`MyRequestsDashboard`, and returns that dashboard object. `$PurchaseRequestList` and the 6
per-status filtered lists are never cleared.
- **Fix:** add `clear $PurchaseRequestList;` right before
  `$NewMyRequestDashboard = create PurchaseApprovals.MyRequestsDashboard (...)` (after the
  last filter/count pair that still needs it). Clearing the 6 intermediate filtered lists too
  is optional — each is only used by its own immediately-following `count()`, so they're much
  shorter-lived; skip unless you want full coverage.

## Also flagged (out of scope for this list-memory audit, noting for visibility)
While sampling nanoflows, `PurchaseApprovals.ChatContext_SendMessage` showed a **pre-existing
Studio Pro model warning** in its `describe` output: "duplicate output variable `$Variable` —
model is invalid." This is unrelated to list clearing and predates this audit — flagging so it
doesn't get lost, but not part of this plan's scope. Worth a quick look next time you're in
that nanoflow.

## Acceptance criteria
Run `mxcli -p "$MPR" describe microflow PurchaseApprovals.<name>` for each and confirm:
- `DS_GetAllUnassignedRequests`: all three branches (`PendingApproval` filter branch,
  `CorporatePurchasingReview` filter branch, and the empty-list `else` branch) show
  `clear $RequestList;` immediately before their respective `return`.
- `DS_GetRequestsForUser`: same — `clear $RequestList;` before each of the three `return`s.
- `SUB_GetEmployeeHiearchyLevel1`: `clear $EmployeeList_Level1;` before
  `return $EmployeeList_Return;`.
- `CalculateDashboardData`: `clear $PurchaseRequestList;` appears after the last
  filter/count pair, before `$NewMyRequestDashboard = create ...`.
- Runtime check: as Approver/CorporatePurchaser, open the unassigned-requests view and the
  manager dashboard; as any role, open "My Requests" — all should show identical data to
  before (memory hygiene only, no intended behavior change).

## Risks / gotchas
- In `DS_GetAllUnassignedRequests`/`DS_GetRequestsForUser`, don't add the clear before the
  `filter(...)` call in branches 1/2 — `$RequestList` is still needed there. It only goes
  right before each branch's `return`, after that branch's own last use of the list.
- Use **CREATE OR MODIFY** (in-place edit), not delete/recreate, for every microflow touched.
- These are memory-hygiene changes only — if any runtime check above shows different data
  after the edit, stop and re-check that specific edit before moving to the next microflow.
