# SPB-119: Titan Time's recent anonymous-grant removals, checked against the app today

Checked 2026-11-05, read-only, against `C:\Users\Josh\Mendix\Titan Time\main`, branch `main`, HEAD
`a7e4ad8f` (2026-11-04 19:45 UTC, "bugfix"; same commit as `origin/main`; working tree clean). Every
fact below comes from the committed MPR v2 files (`mprcontents/`), not from Studio Pro.

Who the anonymous visitor is today (`spb-119-anon-grants-at-head.txt`): guest access on, guest user
role `Anonymous` holds `System.User`, `Main.Anonymous`, `Core.Anonymous`. The default home page is
`Core.Login` (`spb-119-navigation-at-head.txt`). The pages that role can open are `Main.Customer_Approval`,
`Main.Customer_ReviewTimesheetEntry`, `Main.Customer_LinkInvalid`, `Core.Login`,
`Core.ResetPassword_FromToken` and `Core.PrivacyPolicy`. Every microflow or nanoflow those pages call
from the browser, and every one in their layouts, already allows an anonymous role
(`spb-119-anon-pages-and-flow-docs.txt`).

Rule used for "can the visitor still reach it": Mendix checks a flow's allowed roles only when the
browser calls it (a page button, data source, nanoflow). A flow called from another microflow runs
without that check. So a flow with no anonymous role is a problem only if an anonymous page or layout
calls it directly.

**Result: 0 grants to restore.** All 3 grants that 25959982 removed were given back the next day.
Every grant the other four commits removed that is still gone was removed on purpose.

## 25959982 (2026-10-01, "bugfixes"): 3 lost, 0 still gone

| Grant | Still gone today? | Verdict | Reason and evidence |
|---|---|---|---|
| Main.Anonymous on microflow `SUB_GetAttchmentDocmentslist` | No, restored in `fa8f6d17` (2026-10-02, "bugfixes") | Intended (already restored) | At HEAD it allows Consultant, HR, ProjectManager, TitanManager and **Anonymous**. `anon-access --base 25959982 --to fa8f6d17` reports it ADDED back, and `fa8f6d17 -> 73b0683b` (tt-778) keeps it (`spb-119-attachment-restore.txt`). It is the data source of the attachment list on `Customer_ReviewTimesheetEntry` (anonymous page), so the visitor needs it, and has it. Documentation: "Main.Anonymous was removed on 2026-09-30 and granted again by TT-776". Guard: `SUB_CustomerVisit_CoversEntry` returns an empty list when the visit does not cover the entry. |
| Main.Anonymous on microflow `SUB_ShowAttachmentDocument` | No, restored in `fa8f6d17` | Intended (already restored) | At HEAD it allows the 4 staff roles and **Anonymous**. It is the "View this file" button (`btnAttachmentView`) on `Customer_ReviewTimesheetEntry`. Its guard derives the entry from the document and checks the visit (TT-776). |
| Main.Anonymous on microflow `SUB_downladAttachment` | No, restored in `fa8f6d17` | Intended (already restored) | At HEAD it allows Administrator, the 4 staff roles and **Anonymous**. It is the "Download this file" button (`btnAttachmentDownload`) on `Customer_ReviewTimesheetEntry`, with the same guard. |

All three are called today from four pages (`spb-119-roles-and-callers-at-head.txt`):
`Customer_ReviewTimesheetEntry` (Administrator, **Anonymous**), `ReviewTimesheetEntry` (Administrator,
HR, PM, TitanManager), `AssignmentEntry_Process` (HR, TitanManager) and `AssignmentEntry_Details` (no
roles). The entity rules the downloads need are also there for Main.Anonymous: `AttachmentDocument`
(two rules), `AssignmentAttachment` (the grant CLAUDE.md says must stay), `AssignmentEntryApproval`, and
`ExpenseReport` with `ExpenseReportDocuments`. Each one is limited by XPath to entries awaiting customer
approval on a project with an active, unexpired approval visit for the current user.
`anon-access --base 25959982^ --to HEAD` reports "every anonymous grant ... still there (37 kept)".

## c8cb6095 (2026-09-30, "e2e fixes, bugfixes"): 13 lost, 13 still gone

| Grant | Still gone today? | Verdict | Reason and evidence |
|---|---|---|---|
| Guest user role no longer holds `Administration.User` (also listed as a ProjectSecurity line) | Yes | Intended | The password reset by link was rebuilt so it does not need it. `Core.NAV_Password_ResetToken` and `Core.ACT_Password_SetFromToken` (Core.Anonymous, entity access off) use `Core.PasswordResetForm`, which gives Core.Anonymous only the two password fields, "because the signed-out visitor no longer holds Administration.User". Their own documentation says this (`spb-119-anon-pages-and-flow-docs.txt`). |
| Guest user role no longer holds `DocumentGeneration.User` (also listed as a ProjectSecurity line) | Yes | Intended | PDFs are now rendered as the dedicated account `docgen_renderer` (user role HR), falling back to MxAdmin (see `Main.SUB_GetDocumentRenderUser`, `SUB_PDFGenReturn`, TT-805), not as the visitor. No anonymous page calls anything in DocumentGeneration. |
| Main.Anonymous on `ACT_Customer_ApproveHelper_All` | Yes, it has no roles | Intended | Its documentation says: "No longer on any page ... It has no allowed roles since the customer-link security Gate 4 (2026-09-29), so a no-login visitor cannot call it; restore Main.Anonymous only together with a button that needs it." No page or nanoflow calls it. |
| Main.Anonymous on `ACT_PDF_GoTo` | Yes, it allows HR and Administrator | Intended | It is the page microflow the PDF service runs as the render user (HR, or Administrator as the MxAdmin fallback). Its only callers are `SUB_PDFGenReturn` and `SUB_PDFGenReturn_Entry`, both microflows. |
| Main.Anonymous on `Page MonthlyExportPDF` | Yes, it allows HR and Administrator | Intended | It is the monthly PDF page, opened only by `ACT_PDF_GoTo` and `SUB_PDFGenReturn` for the render user. No anonymous page links to it. |
| Main.Anonymous on the `WeekSelectorHelper` entity access rule | Yes | Intended | Used only by the staff week pickers: HRDashboard, `DS_WeeksForTab`, `DS_EntriesForWeek`, `NACT_SetDashWeek` and others (all HR, TitanManager, Administrator, Consultant or PM) and by unit tests. Nothing on any anonymous page uses it. |
| Main.Anonymous on `ACT_Approval_Email` | Yes, it allows the 5 staff roles | Intended | It sends the approval email. Called by `ACT_AssignmentEntry_Process` (HR, TitanManager) and `SUB_Send_ApprovalEmail`, all on the staff side. |
| Main.Anonymous on `SUB_Send_ApprovalEmail` | Yes, it allows the 5 staff roles | Intended | Called by `ACT_Approval_Email` and `SEC_SendQueuesEmails` (HR). It also appears in a documentation string in `SUB_GetDocumentRenderUser`. Never called from an anonymous page. |
| Main.Anonymous on `DS_ApprovalHelper_Customer` | Yes, it has no roles | Intended | The customer's list now comes through `DS_ApprovalHelper_ByToken` (Main.Anonymous, entity access off, a data source on `Customer_Approval`), which calls this one as a sub-microflow. That call does not check roles. No page uses it directly. |
| Main.Anonymous on `DS_CustomerApproval_HasPending` | Yes, it has no roles | Intended | Its only caller is `ACT_Customer_ApproveHelper_All` (no roles, not on any page). The "Approve All" check (`dvApproveAllGate`) is no longer on `Customer_ReviewTimesheetEntry` or `Customer_Approval`. **Note:** its documentation still says it is the data source of `dvApproveAllGate` and "Granted to Main.Anonymous". That is out of date, but it is not a grant to restore. |
| Main.Anonymous on `SUB_GrabMyAccount` | Yes, it allows the 5 staff roles | Intended | It looks up a signed-in user's own account. Used by `CreateTimesheet`, `ConsultantDashboard`, `ACT_Email_RemindCustomer` and the `Titan_Theme.Snip_MyProfile` snippet. That snippet is only in the `Titan_TopBar_Layout` layout. The anonymous pages use `Titan_TopBar_Blank`, `Titan_Blank` or `Atlas_Core.PopupLayout`, and none of those has it. |

The same run recorded 3 grants as ADDED: `Customer_ReviewTimesheetEntry` was re-created with
Main.Anonymous, plus `SUB_DownloadExpenseReport` and the `PasswordResetForm` rule.
`anon-access --base c8cb6095^ --to HEAD` still lists these 13 as LOST, which matches the table above.

## b2202878 (2026-09-28, "Adding HR Grid, now theme"): 4 lost, 4 still gone

| Grant | Still gone today? | Verdict | Reason and evidence |
|---|---|---|---|
| Guest user role no longer holds `Atlas_Core.User` | Yes | Intended | The only Atlas_Core.User content an anonymous page reaches is `Atlas_Core.FeedbackWidget` in the `Titan_TopBar_Blank` layout (used by `Customer_Approval`). That widget is visible only to `Atlas_Core.Administrator` and `Atlas_Core.User`, so it is now hidden from the customer, which is what this change was for. The flows that need the role (`DS_Account_CurrentUser`, `OCH_UpdateUserLanguage`) are not on any anonymous page or layout. |
| `Atlas_Core.User` ProjectSecurity line `UserRoles[Anonymous].ModuleRoles[]` | Yes | Intended | The same change as the row above. |
| Guest user role no longer holds `FeedbackModule.User` | Yes | Intended | The feedback widget is hidden from the visitor (row above), so its nanoflows and pages (`ACT_Open_Feedback_Modal`, `ShareFeedback` and the rest, all FeedbackModule.User) are never opened from an anonymous page. |
| `FeedbackModule.User` ProjectSecurity line | Yes | Intended | The same change as the row above. |

## 0e5d73ea (2026-08-05, "export fix"): 1 lost, 1 still gone

| Grant | Still gone today? | Verdict | Reason and evidence |
|---|---|---|---|
| Main.Anonymous on `Page Customer_Approve` (document deleted) | Yes, the page does not exist | Intended | The page was deleted. Nothing at HEAD references `Main.Customer_Approve` (callers: none). The page the customer actually uses, `Main.Customer_Approval` (Administrator, Anonymous, TitanManager), existed before and after this commit (`git ls-tree 0e5d73ea^` and `0e5d73ea` both have unit 0a527a14) and still does. |

## 64a19fb4 (2026-08-05, "cleaning up unused flows"): 21 lost, 21 still gone

| Grant | Still gone today? | Verdict | Reason and evidence |
|---|---|---|---|
| Guest user role no longer holds `OIDC.Anonymous` (plus its ProjectSecurity line) | Yes | Intended | The OIDC module was removed. Titan Time's `CLAUDE.md` says: "OIDC/Entra SSO was removed on 2026-08-05: don't bring it back without asking." Nothing at HEAD references `OIDC.`. |
| OIDC.Anonymous on 15 OIDC documents: pages `Login_Web_Button`, `Login_PWA_Online_Button`, `Login_PWA_Offline_Button`; nanoflows `DS_StartWebLogin`, `ACT_StartWebSignIn`, `DS_ClientConfigExt`, `DS_GetReturnURL`; microflows `GetAuthorizationURL`, `GetDefaultAuthorizationURL`, `DS_GetClientConfigurationList`, `GetAuthorizationURLAndSetCookie`, `SUB_GET_ClientConfigExt`; entity rules on `ClientConfig` and `ClientConfig_Ext` (all deleted) | Yes, deleted | Intended | Removed with the OIDC module (row above). None of these exist at HEAD. |
| Core.Anonymous on `Page LoginSSO` (deleted) | Yes, deleted | Intended | This was the SSO sign-in page, removed with OIDC. Sign-in today is `Core.Login` (Core.Anonymous), which is also the default home page. Nothing references `Core.LoginSSO`. |
| Main.Anonymous on `Page Customer_ReviewTimesheetEntry` (deleted) | **Re-created**: a new page with the same name allows Administrator and **Anonymous** | Intended (replaced) | The checker counts it as deleted because the document ID changed. A page with this name was added in c8cb6095 with Main.Anonymous, and `anon-access --base 64a19fb4^ --to HEAD` lists it as ADDED. The visitor reaches it today. |
| Main.Anonymous on `Page Customer_Timesheets_OLD` (deleted) | Yes, deleted | Intended | An old page ("_OLD"). Nothing references it. |
| Main.Anonymous on `Nanoflow SUB_HideShowRejection` (deleted) | Yes, deleted | Intended | Nothing references it. The reject flow today is `ACT_Customer_RejectPage` (Main.Anonymous), a button on `Customer_ReviewTimesheetEntry`. |
| Main.Anonymous on `Microflow ACT_Customer_ApprovalTest_GoTo` (deleted) | Yes, deleted | Intended | A test shortcut. Nothing references it. |

## Commands run (output in the files named)

```
# 1. Which of each commit's lost grants are still gone today  -> spb-119-anon-access-to-head.txt
node anon-access.mjs --checkout "C:\Users\Josh\Mendix\Titan Time\main" --base <c>^ --to HEAD
   for c in 25959982 c8cb6095 b2202878 0e5d73ea 64a19fb4
   25959982: RESULT every anonymous grant ... still there (37 kept)          exit 0
   c8cb6095: RESULT 13 ... gone (the same 13 as at the time)                 exit 1
   b2202878: 17 gone = its 4 + c8cb6095's 13                                 exit 1
   0e5d73ea: 25 gone = its 1 + 07df07e8's 8 (07df07e8 is outside this ticket) + b2202878's 4
             + 12 of c8cb6095's 13 (DS_CustomerApproval_HasPending did not exist yet at 0e5d73ea^)
   64a19fb4: 46 gone = its 21 (Customer_ReviewTimesheetEntry counted as deleted but re-added under a new ID)
             + the grants removed by later commits

# 2. When the attachment grants came back  -> spb-119-attachment-restore.txt
git log 25959982^..HEAD -- <the 3 attachment microflow units>
   73b0683b 2026-10-05 tt-778 / fa8f6d17 2026-10-02 bugfixes / 25959982 2026-10-01 bugfixes
node anon-access.mjs --base 25959982 --to fa8f6d17   -> ADDED Main.Anonymous on all 3 (+ AttachmentDocument, AssignmentEntryApproval rules)
node anon-access.mjs --base fa8f6d17 --to 73b0683b   -> every grant kept (11 kept)

# 3. Every anonymous grant at HEAD  -> spb-119-anon-grants-at-head.txt
node spb-119-model-reader.mjs <checkout> anon

# 4. Allowed roles and callers at HEAD for each lost grant  -> spb-119-roles-and-callers-at-head.txt
node spb-119-model-reader.mjs <checkout> roles <names...>
node spb-119-model-reader.mjs <checkout> callers <Module.Name...>

# 5. What each anonymous page and its layout calls; flow documentation  -> spb-119-anon-pages-and-flow-docs.txt
# 6. Navigation home and sign-in pages  -> spb-119-navigation-at-head.txt
```

`spb-119-model-reader.mjs.txt` is the small read-only reader used in steps 3 to 5 (it uses the suite's
`lib/bson.mjs`). Rename it to `.mjs` to run it. It reads the `.mxunit` files on disk, which match HEAD
because the working tree is clean. A "caller" is any unit whose bytes contain the qualified name, so
the lists can include documentation mentions, never fewer than the real callers.

The mirror (`Titan Time\ui`) agrees. The `fixtures/model/Main.Customer_ReviewTimesheetEntry.json`
fixture (2026-11-04 save) has `btnAttachmentView` -> `SUB_ShowAttachmentDocument`,
`btnAttachmentDownload` -> `SUB_downladAttachment` and the list data source
`SUB_GetAttchmentDocmentslist`. `fixtures/data/gates.json` lists compiled actions by build ID, not by
flow name, so it was not used for this check.

## Restore items (Titan Time tickets)

None. Every grant these five commits removed is either back (25959982's three, restored by
`fa8f6d17`/TT-776) or removed on purpose. Nothing the anonymous customer reaches today calls a flow,
page or entity that lacks an anonymous role.

Optional tidy-up for Titan Time (not a restore):

- **TT: Correct the out-of-date notes on DS_CustomerApproval_HasPending.** Its notes still say it is
  the "Approve All" check on `Customer_Approval` and allowed for Main.Anonymous. Today it has no
  allowed roles and only `ACT_Customer_ApproveHelper_All` calls it, which no page uses.
