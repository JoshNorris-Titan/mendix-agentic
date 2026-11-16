# PUR — Restore "Attachments" section on My Request

## What happened (root cause)
Commit `b78f690d` ("Formatting fixes", 2026-05-07, author jnorris) converted the 3-column
`layoutgrid`/`row`/`column` layout inside `PurchaseApprovals.MyRequest_View`'s main dataview
into a flat flex `container` (cosmetic-only change — a `Style: 'display:flex; flex-direction:
row; ...'` container replacing the grid). Two of the three column cards (`container12`,
`container13`, `container15`) survived the conversion; the third card, which held the entire
**Attachments** section, was dropped during the rewrite and never re-added. Confirmed by
diffing `mxcli describe page PurchaseApprovals.MyRequest_View` at the parent commit
(`80384f68`, has the section) vs `b78f690d` (section gone) — direct MDL diff shows the whole
container disappearing with no equivalent added elsewhere. Current HEAD has zero references
to "Attachment" anywhere on this page.

Nothing downstream was deleted — this is a pure page-layout restore, not new development:
- Microflow `PurchaseApprovals.Attachment_NewEdit` (creates a `PurchaseApprovals.Attachment`
  linked to `$Request` via association `Attachment_Request`, shows popup
  `PurchaseApprovals.Attachment_View` to fill in the file) — still exists, currently has zero
  callers.
- Microflows `PurchaseApprovals.ACT_DownloadAttachment` and `PurchaseApprovals.DeleteAttachment`
  — still exist, currently unused.
- Entity `PurchaseApprovals.Attachment` (extends `System.FileDocument`) — security grants for
  all 5 roles (Administrator/Requester/Approver/CorporatePurchaser/PlantPurchaser) are already
  in place and unchanged; no security work needed.

## What to rebuild
Inside `PurchaseApprovals.MyRequest_View`, in the third flex card (currently ends after
`container15`, which holds Account Assignment / Order Number / Cost Center / Profit Center /
GL Account), add a new card container with this content (this is the exact widget tree at the
last-good commit, pulled from raw BSON dump — not reconstructed from memory):

```
container container10 (
  Class: 'card',
  DesignProperties: ['Shade': 'Light', 'Background color': 'Background Primary']
) {
  dynamictext label22 (Content: 'Attachments', RenderMode: H5)
  pluggablewidget 'com.mendix.widget.web.gallery.Gallery' gallery1 (
    -- Context: $currentObject (RequestHelper), $gallery1 (selection)
  ) {
    -- DataSource: XPath source, entity PurchaseApprovals.Attachment,
    --   via association PurchaseApprovals.Attachment_Request (no extra XPath constraint —
    --   the association path alone scopes it to attachments on this Request)
    filter filter1 {
      actionbutton actionButton22 (
        Caption: 'ACT Attachment Create',
        Action: microflow PurchaseApprovals.Attachment_NewEdit,
        ButtonStyle: Primary
      )
    }
    template template1 {
      layoutgrid layoutGrid4 {
        row row1 {
          column col1 (DesktopWidth: AutoFill) {
            dynamictext text5 (Content: 'Tekst', ContentParams: [{1} = Name], Class: 'input-label')
          }
          column col2 (DesktopWidth: AutoFill) {
            dynamictext text6 (Content: 'Tekst', ContentParams: [{1} = createdDate], Class: 'input-label')
          }
          column col3 (DesktopWidth: AutoFill) {
            actionbutton actionButton25 (Caption: 'Verwijderen', Action: microflow PurchaseApprovals.ACT_DownloadAttachment)
            actionbutton actionButton24 (Caption: 'Verwijderen', Action: microflow PurchaseApprovals.DeleteAttachment)
          }
        }
      }
    }
  }
}
```
Notes on the above:
- `Name` and `createdDate` are inherited from `System.FileDocument`/`System` — no custom
  attributes needed on `Attachment`.
- The two `actionbutton` captions in the template are both literally "Verwijderen" (Dutch for
  "Delete") in the original — that's copy-paste residue from whoever built this originally, not
  something you need to fix as part of this restore (feel free to relabel one to "Download" if
  you want to improve it while you're in there, but it's out of scope for "restore what broke").
- The Gallery widget is the standard Mendix Marketplace **Gallery** widget
  (`com.mendix.widget.web.gallery.Gallery`) — already a dependency of this project (used
  elsewhere), no new marketplace import needed.

## Recommended execution method
Since Studio Pro is already open on this same git-backed project (the `mprcontents/` folder
*is* the Team Server git format), the safest way to do this with full fidelity — rather than
hand-rebuilding the Gallery widget's XPath data source from scratch in the UI — is:

1. In Studio Pro, open **Version control → History** (or right-click the project → History).
2. Find commit `80384f68` ("PO Create Grouping") — the last commit before the section was lost.
3. Use Studio Pro's compare/merge view against that revision, scoped to
   `PurchaseApprovals.MyRequest_View` only.
4. Selectively merge back **only** the missing `container10` (Attachments card) into the
   current page — do **not** revert the whole page, since ~24 legitimate commits landed on
   this page after `80384f68` (budgetary flow, cancel-requests, org hierarchy, conversational
   UI/chat, PO create grouping, cost center/GL naming, etc.) and a full revert would undo all
   of that.
5. Save, and manually verify the merged container's `DataSource` on the Gallery widget still
   points at entity `PurchaseApprovals.Attachment` via association
   `PurchaseApprovals.Attachment_Request` (Studio Pro's merge tool should carry this over
   correctly since it's a straight copy of the old widget definition, but double-check the
   widget's Data Source tab after merging).

If the history/merge tool isn't practical for some reason, fall back to rebuilding manually in
Studio Pro using the widget tree and data-source details above.

## Acceptance criteria
- `mxcli describe page PurchaseApprovals.MyRequest_View` shows a container with
  `dynamictext (Content: 'Attachments', RenderMode: H5)` followed by a
  `pluggablewidget 'com.mendix.widget.web.gallery.Gallery'` inside the third card of the main
  row, with a filter button calling `microflow PurchaseApprovals.Attachment_NewEdit`.
- `mxcli context PurchaseApprovals.Attachment_NewEdit` — "Direct Callers" (or equivalent
  "Shown By"/action-caller check) is no longer empty; it should show it's wired from
  `MyRequest_View`.
- `mxcli context PurchaseApprovals.Attachments` — irrelevant snippet, ignore (that's a separate
  unused snippet from the same era, not touched by this fix).
- Runtime check: open a Request in "My Request" view, confirm the Attachments card renders,
  clicking the add button opens the attachment upload popup, and an uploaded attachment shows
  up in the gallery with working download/delete buttons.

## Risks / gotchas
- Don't do a full-page revert to `80384f68` — see step 4 above, that would destroy ~14 months
  of legitimate later work on this page.
- This container lives inside a `dataview` scoped to `$currentObject` = `RequestHelper` (not
  `$Request` directly) — the Gallery's association path (`Attachment_Request` →
  `PurchaseApprovals.Attachment`) needs to resolve from whatever the current dataview context
  is; if Studio Pro complains about the association path when merging/rebuilding, check that
  `RequestHelper` still exposes a path to `Request` (it did in the original, since the button's
  microflow parameter is `$Request` at the page-parameter level, not via `RequestHelper`).
- There's a same-name, same-era, currently-unused snippet `PurchaseApprovals.Attachments` with
  a similar (but not identical) layout — don't confuse the two or accidentally wire that one in
  instead; it has a "delete" button visibility rule (`System.owner = CurrentUser`) that the
  original inline version didn't have.
