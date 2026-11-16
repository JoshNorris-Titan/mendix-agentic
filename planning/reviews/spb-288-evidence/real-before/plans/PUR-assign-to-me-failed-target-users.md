# PUR-???? — "Assign to Me" crashes on Unassigned tab

Crash is fixed. Two things left: restore real escalation in `SUB_GetManager`, and swap the fallback
pool. Below is current state → target state for each file still in play, then the untouched items.

---

## 1. `SUB_GetManager` — restore escalation

**How it is:** signature is already `List of Administration.Account`; every retrieve is empty-guarded
so nothing throws. But the manager-check block is a single linear pass, not a loop — `$LoopDepth` is
declared and incremented once and can never reach 20, and `set $Supervisor = $Manager/Supervisor`
sets a variable nothing reads again. Two consequences: (a) an insufficient or missing `ApprovalLimit`
never tries the next supervisor up — it falls straight to the fallback pool; (b) when it falls through
on a missing `ApprovalLimit`, it logs `'reached 20 iterations'`, which is the wrong message for that
case. Also, the blank-supervisor check is inverted (`!=` where it should be `=`), so it only actually
guards the true-null case.

**What I want it to be:** the original `while true` (Mendix's **Endless Loop** — Loop shape, type
*Endless loop*, not *iterate over list*) restored, with the guards Josh already wrote moved to the top
of the loop body instead of a one-shot check, and **both** "no `ApprovalLimit`" and "insufficient
`ApprovalLimit`" escalating instead of only the latter.

**Steps:**
1. Move `declare $LoopDepth Integer = 0;` to **before** the loop (declared once, not per pass).
2. Wrap everything from `retrieve $Manager` through `set $Supervisor = $Manager/Supervisor` in a
   **Loop** shape, type **Endless loop**.
3. First activity inside the loop: `set $LoopDepth = $LoopDepth + 1;` then Decision
   `$LoopDepth > 20` → log error `'Loop for finding supervisor with approval limit that works for
   request reached 20 iterations. Request: {1}'` → `return $AccountList`.
4. Next: fix and move the blank-supervisor check inside the loop, condition corrected to
   `$Supervisor = empty or trim($Supervisor) = ''` → log `'No Supervisor found for current employee
   for {1}'` → `return $AccountList`.
5. `retrieve $Manager from Employee where EmployeeId = $Supervisor limit 1;` → if empty, log
   `'No manager found for requestor for {1}'` → `return $AccountList`.
6. `retrieve $ApprovalLimit from $Manager/ApprovalLimit_Employee;`
7. Decision `$ApprovalLimit = empty or $ApprovalLimit/MaxAmount = empty` **or**
   `$ApprovalLimit/MaxAmount < $Request/TotalAmount` (combine both "can't use this manager" cases
   into one escalate branch):
   - **True** → `set $Supervisor = $Manager/Supervisor;` and let control fall through to the bottom of
     the loop body (no `continue` needed — reaching the end re-enters the endless loop).
   - **False** (this manager qualifies) → `retrieve $ManagerAccount from Account where EmployeeId =
     $Manager/EmployeeId limit 1;` → `split type $ManagerAccount` → `case Account`: add to
     `$AccountList`, `return $AccountList`; `else`: add `$Requestor` to `$AccountList`,
     `return $AccountList`.
8. Delete the now-redundant duplicate `'reached 20 iterations'` log node that currently sits after the
   inner `if $ApprovalLimit...` block — it's only correct in the depth-exceeded case (step 3), not
   here.

---

## 2. `FindTargetUsers_RequestItem_Manager` — swap the fallback pool

**How it is:** `count($ManagerList) = 0` branch logs an error and returns every `Administrator`.

**What I want it to be:** fall back to any manager whose `ApprovalLimit` actually covers the request;
only drop to `Administrator` if literally nobody qualifies.

**Steps** — replace the `else` branch's `retrieve $Administrators` / `return $Administrators` with:
1. ```
   retrieve $EligibleEmployees from PurchaseApprovals.Employee
     where [PurchaseApprovals.ApprovalLimit_Employee/PurchaseApprovals.ApprovalLimit/MaxAmount >= $Request/TotalAmount];
   ```
   Validated with `mxcli check --references` against the live model — syntax and association path both
   resolve. Single retrieve, no loop needed for this hop — `ApprovalLimit_Employee` is `Owner: Both`,
   so it traverses fine from the `Employee` side despite `ApprovalLimit` being the association's
   `FromEntity`.
2. `$FallbackAccounts = create list of Administration.Account;`
3. `loop $IteratorEmployee in $EligibleEmployees begin` — `retrieve $MatchingAccount from
   Administration.Account where EmployeeId = $IteratorEmployee/EmployeeId limit 1;` → if not empty,
   `add $MatchingAccount to $FallbackAccounts;` → `end loop;`
   (Loop is required here — `Employee`↔`Account` is a plain `EmployeeId` string match, not a formal
   association, so there's no single-retrieve XPath across it.)
4. Decision `count($FallbackAccounts) = 0`:
   - **True** → log error, then keep the existing `retrieve $Administrators` / `return $Administrators`
     as the last-resort backstop.
   - **False** → `return $FallbackAccounts`.
5. **Depends on step 1's fix.** Until `SUB_AdvanceRequestItem` commits status before starting the
   workflow (separate ticket, §5 below), `TotalAmount` reads `0` at targeting time, so this retrieve
   matches almost anyone with any `ApprovalLimit` row. Not wrong — just not amount-scoped until that
   ships.

---

## 3. `ACT_PersistEmployee` — not started

Still the original blanket `delete $EmployeeList_Remove`, no guard on `$Supervisor = empty` before
`change $Supervisor (HasSubordinates = true)`. This is what generates dangling `Supervisor` pointers on
every sync run.

**Steps:**
1. In the supervisor-linking loop, after `$Supervisor = find($EmployeeList_Commit, EmployeeId =
   $IteratorEmployee/Supervisor)`, add Decision `$Supervisor = empty` → log warning with the dangling
   `EmployeeId` → `continue`.
2. Replace the blanket delete — recommended: add an `Inactive` boolean, mark instead of deleting.
   Alternatives: re-point subordinates' `Supervisor` before deleting, or refuse to delete where
   `HasSubordinates = true` and log for manual cleanup.
3. Log every deletion (currently silent).

---

## 4. Unstick the 2 stuck QA requests — not started, no model change needed

1. ```sql
   SELECT e.EmployeeId, e.FirstName, e.LastName, e.Supervisor
   FROM PurchaseApprovals.Employee e
   WHERE e.Supervisor != '' AND e.Supervisor NOT IN (
     SELECT e2.EmployeeId FROM PurchaseApprovals.Employee e2
   )
   ```
2. Repair: restore deleted managers / fix dangling `Supervisor` strings; ensure every manager in a
   chain has an `ApprovalLimit` with non-blank `MaxAmount`.
3. **Retry** both failed workflow instances from WorkflowCommons **Workflow Admin**.
4. Transient without §3 above: `ACT_PersistEmployee` overwrites `Supervisor` from the DataConnect feed
   every run, so a local-only repair gets undone on the next sync. Durable fix is in the source system
   (HR/SAP), not in Mendix.

---

## 5. Separate ticket — do not bundle

`SUB_AdvanceRequestItem` calls `call workflow` before `Status = PendingApproval` is committed, so
targeting reads `TotalAmount = 0` and both §1 and §2 above are amount-blind until this ships. Commit
before `call workflow`, or pass the amount into targeting explicitly. Changes approver selection for
every request — needs its own regression testing against the threshold rules.

---

## Acceptance criteria

Model — `mxcli -p "Purchasing.mpr" -c "…"`:

1. `DESCRIBE MICROFLOW PurchaseApprovals.SUB_GetManager` → contains a **Loop** (`loop ... end loop`
   or `while true ... end while`, whatever mxcli renders for Endless Loop); `$LoopDepth` declared once,
   before the loop; blank-supervisor check reads `$Supervisor = empty or trim($Supervisor) = ''`; both
   "no limit" and "insufficient limit" route to `set $Supervisor = $Manager/Supervisor` inside the
   loop; only one `'reached 20 iterations'` log node, guarded by `$LoopDepth > 20`.
2. `DESCRIBE MICROFLOW PurchaseApprovals.FindTargetUsers_RequestItem_Manager` → empty branch retrieves
   `Employee` by `ApprovalLimit_Employee/MaxAmount >= TotalAmount`, loops to `Account` by `EmployeeId`,
   falls back to `Administrator` role only if that result is also empty.
3. `DESCRIBE MICROFLOW PurchaseApprovals.ACT_PersistEmployee` → `$Supervisor = empty` guard present;
   no unconditional `delete $EmployeeList_Remove`.
4. `SHOW IMPACT OF PurchaseApprovals.SUB_GetManager` → still exactly 1 caller.
5. `mxcli lint -p "Purchasing.mpr"` → no new errors.

Runtime:

6. `mxcli oql --json "SELECT COUNT(*) FROM System.Workflow WHERE State = 'Failed'"` → `0`.
7. The §4 step-1 query returns 0 rows.

Manual:

8. Requester with a valid chain, request amount within their immediate supervisor's limit → targets
   that supervisor, same as before all of this started.
9. Requester with a valid chain, amount above the immediate supervisor's limit → **escalates** to the
   next supervisor up whose limit covers it (this is the behavior §1 restores — verify it actually
   climbs, not just doesn't crash).
10. Requester whose chain is broken (dangling pointer or no `ApprovalLimit` anywhere in the chain) →
    no crash; targets the ApprovalLimit-based fallback pool from §2; error logged.
11. Nobody company-wide has sufficient `ApprovalLimit` → falls back to `Administrator` role; error
    logged; still no crash.
12. Click **Assign to Me** on any of the above → assigns cleanly, no error dialog.
13. `Employee.Supervisor` pointed at itself → `$LoopDepth > 20` trips, no hang.
