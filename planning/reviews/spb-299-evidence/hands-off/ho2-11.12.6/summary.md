# PROOF-11126-1224211220 — Triple a number

## The intended change

**Feature.** The app can already double a number. This gives it the matching ability to triple one, along with an
automatic check that the answer is right. Nobody using the app will see anything different: it is a building block
behind the scenes, and the check is there so that a later mistake in it gets noticed.

All four acceptance criteria were met.

## Summary of changes

ADDED NEW MICROFLOW MyFirstModule.SUB_Number_Triple:
this takes a whole number and returns three times it in order to give the app a tripling calculation beside the doubling one

ADDED NEW MICROFLOW MyFirstModule.UT_SUB_Number_Triple_Triples:
this triples 7 and checks the answer is 21 in order to catch a later mistake in the calculation

Nothing that was there before was changed. The build made no choices beyond the plan, and the review led to no fixes.

## Test results

- AC1 Tripling 7 gives 21 — met: the new test's last step reads "Tripling 7 gave 21".
- AC2 The new automatic check passes, and so does the one that was already there — met: in the run after the review,
  both are recorded as succeeded, and no test in the app failed (the module counts 11).
- AC3 The app has no errors — met: the app built and started (`answered 200 after 31 s`), and with it closed
  `mx check` says "The app contains: 0 errors."
- AC4 Everything already in the app stays as it was — met: the saved app differs from before only by the two new flows,
  and the doubling test still gives 42 for 21.

**The new test can fail:** with the calculation changed to times 4 and the app restarted, it failed ("Tripling 7 gave
28"). The calculation was then put back, checked and re-run.

**How AC2 was proven:** the test runner can't tell which tests ran in this app (its proof address answers 404), so it
reported them as unproven. The names and results above come from the Unit Testing module's own records in the local
test database.

**Not run:** lint is off for this project, and it sets no checks of its own. No screen changed, so there was no demo or
design comparison. The running app wasn't signed in to as each role (`roleScreens` is off).

## Deploy checklist: none

## Review level

Level 2, one fresh reviewer; no blockers and nothing to fix. The run chose the level itself: two small logic flows
copied from an existing pattern.

## Commit

`c0f174d4cb`, pushed to `ticket/PROOF-11126-1224211220`. Not merged to `main`.

SET ASIDE 50 generated files Studio Pro rewrote by itself, left out of the commit. Their hand-written code is the same
as in the last commit. Copies are in
`C:\Users\josh52\AppData\Local\prove-version\11.12.6\hands-off\.claude\state\autonomous\tickets\PROOF-11126-1224211220-set-aside`.

- javascriptsource/datawidgets/actions: Reset_All_Filters.js, Reset_Filter.js, Set_Filter.js
- javascriptsource/nanoflowcommons/actions: Base64Decode.js, Base64DecodeToImage.js, Base64Encode.js,
  CallPhoneNumber.js, ClearCachedSessionData.js, ClearLocalStorage.js, DraftEmail.js, FindObjectWithGUID.js,
  GenerateUniqueID.js, Geocode.js, GetCurrentLocation.js, GetCurrentLocationMinimumAccuracy.js, GetGuid.js,
  GetObjectByGuid.js, GetPlatform.js, GetRemoteUrl.js, GetStorageItemObject.js, GetStorageItemObjectList.js,
  GetStorageItemString.js, GetStraightLineDistance.js, HideProgress.js, IsConnectedToServer.js, NavigateTo.js,
  OpenMap.js, OpenURL.js, RefreshEntity.js, RefreshObject.js, Reload.js, RemoveStorageItem.js,
  RequestLocationPermission.js, ReverseGeocode.js, SendTextMessage.js, SetStorageItemObject.js,
  SetStorageItemObjectList.js, SetStorageItemString.js, Share.js, ShowConfirmation.js, ShowProgress.js, SignIn.js,
  SignOut.js, StorageItemExists.js, TimeBetween.js, ToggleSidebar.js, Wait.js
- javascriptsource/webactions/actions: TakePicture.js
- javasource/feedbackmodule/actions: ValidateEmail.java, XSS_Sanitizer.java

Process lesson: Phase A's instructions give a plan Status wording that the approval hook refuses, so the two need to agree → goes to: skill (proposed only: in `autonomous/reference/run.md`, Phase A step 4, use `plan, awaiting approval`)
