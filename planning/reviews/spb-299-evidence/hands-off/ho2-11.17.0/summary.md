# PROOF-11170-1224214936 — Triple a number

**Feature.** The app can already double a number; it will now be able to triple one as well, with an
automatic check that proves the answer is right. Nobody using the app sees anything different:
nothing on screen uses it yet. The goal is a small, safe change that shows a piece of work can go from
request to finished with no person building it.

All four acceptance criteria were met.

## Summary of changes

ADDED NEW MICROFLOW MyFirstModule.SUB_Number_Triple:
this takes a whole number and returns three times it in order to give the app a tripling calculation beside the
doubling one

ADDED NEW MICROFLOW MyFirstModule.UT_SUB_Number_Triple_Triples:
this calls SUB_Number_Triple with 7 and checks the answer is 21 in order to catch the calculation ever going wrong

Build choice: the activities' positions on the canvas were left to Studio Pro's automatic layout. No deviations from
the plan; no review fixes were needed.

## Proof

- **AC1** Tripling 7 gives 21 — met: the new test, which asserts 21 for 7, passed in the running app.
- **AC2** The new automatic check for tripling passes, and so does the existing one for doubling — met: the app's
  log says `Finished unit test MyFirstModule.UT_SUB_Number_Double_Doubles: _3_Success` and
  `Finished unit test MyFirstModule.UT_SUB_Number_Triple_Triples: _3_Success`.
- **AC3** The app has no errors — met: `started: http://localhost:8233/ answered 200 after 20 s`, and
  `mx check: The app contains: 0 errors.`
- **AC4** Everything that was in the app before is unchanged — met: the commit holds the two new flows and the
  app's main file, which Studio Pro writes on every save; no other document is in it.

**Unit tests:** 11 run, 0 failed, after the review. The test runner itself exited 3 ("which tests ran is unproven"),
because this app has no proof endpoint; the names above come from the app's own log.
**New test shown red:** with the flow deliberately changed to times 2, `UT_SUB_Number_Triple_Triples` failed
(`SHOWN RED`). The flow was then put back and the tests passed.
**Checks before the commit:** nothing stopped it. Lint is off for this project and it sets no checks of its own.
**Screens:** none changed, so none were looked at. The running app wasn't signed in to as each role
(`roleScreens` is off for this project).

## Deploy checklist: none

## Review level

Level 2, chosen by the run as there was no person to pick: two small new flows, the same shape as the existing pair. One
fresh reviewer found no blockers and nothing to fix.

## Demo

None: nothing a user sees changed.

## Commit

`ddb5cc98350a8274f2914846542fd575fe25a494`, pushed to `ticket/PROOF-11170-1224214936`. Nothing was merged to main.

`SET ASIDE 50 generated file(s) Studio Pro rewrote by itself; the ticket's commit leaves them out.` Their
hand-written code is the same as in the last commit. The rewritten copies are in
`C:\Users\josh52\AppData\Local\prove-version\11.17.0\hands-off\.claude\state\autonomous\tickets\PROOF-11170-1224214936-set-aside`:

- `javascriptsource/datawidgets/actions` (3): Reset_All_Filters.js, Reset_Filter.js, Set_Filter.js
- `javascriptsource/nanoflowcommons/actions` (44): Base64Decode.js, Base64DecodeToImage.js, Base64Encode.js,
  CallPhoneNumber.js, ClearCachedSessionData.js, ClearLocalStorage.js, DraftEmail.js, FindObjectWithGUID.js,
  GenerateUniqueID.js, Geocode.js, GetCurrentLocation.js, GetCurrentLocationMinimumAccuracy.js, GetGuid.js,
  GetObjectByGuid.js, GetPlatform.js, GetRemoteUrl.js, GetStorageItemObject.js, GetStorageItemObjectList.js,
  GetStorageItemString.js, GetStraightLineDistance.js, HideProgress.js, IsConnectedToServer.js, NavigateTo.js,
  OpenMap.js, OpenURL.js, RefreshEntity.js, RefreshObject.js, Reload.js, RemoveStorageItem.js,
  RequestLocationPermission.js, ReverseGeocode.js, SendTextMessage.js, SetStorageItemObject.js,
  SetStorageItemObjectList.js, SetStorageItemString.js, Share.js, ShowConfirmation.js, ShowProgress.js, SignIn.js,
  SignOut.js, StorageItemExists.js, TimeBetween.js, ToggleSidebar.js, Wait.js
- `javascriptsource/webactions/actions` (1): TakePicture.js
- `javasource/feedbackmodule/actions` (2): ValidateEmail.java, XSS_Sanitizer.java

Process lesson: the run guide tells Phase A to set the plan's Status to "plan, awaiting approval on the review page", but
the approval hook refuses any new plan containing "on the review page"; proposed fix: shorten the guide's wording to
"plan, awaiting approval" → goes to: skill (`autonomous/reference/run.md`, Phase A step 4). Not changed by this run.
