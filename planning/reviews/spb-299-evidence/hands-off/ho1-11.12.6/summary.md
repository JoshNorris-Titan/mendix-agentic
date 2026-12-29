# PROOF-11126-1224193015 — Triple a number

**Feature.** The app can already double a number behind the scenes. This adds a way to triple one, along with an
automatic check that it gives the right answer. Nobody using the app will see anything different: no screen uses it
yet. It is a small, safe piece of work on a test app, there to show that a change can go from request to finished with
nobody stepping in.

**One criterion is only partly proven by name (AC2):** the last test run had no failures, but this app can't report
which tests ran.

## Acceptance criteria

- **AC1** Tripling 7 gives 21. **Met:** the new test asserts exactly this. It failed when the calculation was broken on
  purpose, and the run after it was put back had no failures.
- **AC2** The new automatic check passes, and so does the one that was already there. **New one: met** (as AC1).
  **Existing one: no failure reported, but NOT CHECKED by name.** The module counted 11 tests and 0 failures. To see it
  by name, open the Unit Testing screen in the running app and run `UT_SUB_Number_Double_Doubles`.
- **AC3** The app has no errors. **Met:** `mx check: The app contains: 0 errors.`, and the app built and started on the
  change.
- **AC4** Nothing that is in the app today changes: no screen, no permission, no stored information, no existing
  behaviour. **Met:** the only model documents changed are the two new ones.

## Summary of changes

ADDED NEW MICROFLOW MyFirstModule.SUB_Number_Triple:
this does `$Number * 3` on the whole number it is given in order to return three times that number

ADDED NEW MICROFLOW MyFirstModule.UT_SUB_Number_Triple_Triples:
this does a call to SUB_Number_Triple with 7, reports the result and asserts 21 in order to catch the calculation going
wrong

Nothing calls SUB_Number_Triple yet except its test, as the ticket asked.

## Checks

- **Error check:** clean on both flows; whole app 0 errors. `started: http://localhost:8224/ answered 200 after 22 s`.
- **Unit tests:** `API tests=11 failures=0`. Which tests ran is unproven (`PROOF NOT AVAILABLE (HTTP 404)`).
- **New test shown able to fail:** `SHOWN RED MyFirstModule.UT_SUB_Number_Triple_Triples -- One or more assertions failed`.
- **Lint and project checks:** none set for this project.
- **Screens and roles:** no screen changed. The running app wasn't signed in to as each role (off for this project).
- **Not re-run:** none; the review led to no fixes.

**Review level:** 2, chosen by the run because the change is small and copies an existing pattern. One fresh reviewer,
no findings.

**Deploy checklist: none**

**Demo:** none; nothing a user sees changes.

## Commit

`2329d466ab`, pushed to `ticket/PROOF-11126-1224193015`. Not merged to main. It holds the two new flows and the project
file, which Studio Pro writes on every save.

**SET ASIDE 50 generated files** that Studio Pro rewrote by itself; their hand-written code is the same as in the last
commit. Copies are in
`C:\Users\josh52\AppData\Local\prove-version\11.12.6\hands-off\.claude\state\autonomous\tickets\PROOF-11126-1224193015-set-aside`.

- `javascriptsource/datawidgets/actions`: Reset_All_Filters.js, Reset_Filter.js, Set_Filter.js
- `javascriptsource/nanoflowcommons/actions`: Base64Decode.js, Base64DecodeToImage.js, Base64Encode.js,
  CallPhoneNumber.js, ClearCachedSessionData.js, ClearLocalStorage.js, DraftEmail.js, FindObjectWithGUID.js,
  GenerateUniqueID.js, Geocode.js, GetCurrentLocation.js, GetCurrentLocationMinimumAccuracy.js, GetGuid.js,
  GetObjectByGuid.js, GetPlatform.js, GetRemoteUrl.js, GetStorageItemObject.js, GetStorageItemObjectList.js,
  GetStorageItemString.js, GetStraightLineDistance.js, HideProgress.js, IsConnectedToServer.js, NavigateTo.js,
  OpenMap.js, OpenURL.js, RefreshEntity.js, RefreshObject.js, Reload.js, RemoveStorageItem.js,
  RequestLocationPermission.js, ReverseGeocode.js, SendTextMessage.js, SetStorageItemObject.js,
  SetStorageItemObjectList.js, SetStorageItemString.js, Share.js, ShowConfirmation.js, ShowProgress.js, SignIn.js,
  SignOut.js, StorageItemExists.js, TimeBetween.js, ToggleSidebar.js, Wait.js
- `javascriptsource/webactions/actions`: TakePicture.js
- `javasource/feedbackmodule/actions`: ValidateEmail.java, XSS_Sanitizer.java

Process lesson: the run's instructions ask for a plan status that the approval hook refuses (it contains the words "on
the review page"), so this plan used the template's shorter status; one of the two should change → goes to: skill
(proposed, not made)
