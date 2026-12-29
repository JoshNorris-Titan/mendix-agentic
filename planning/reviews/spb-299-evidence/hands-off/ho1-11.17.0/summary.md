# PROOF-11170-1224192151 — Triple a number

AI Generated Summary

**Feature.** The app can already double a number; this teaches it to triple one too, with an
automatic check that the answer is right. Nobody using the app will see anything different: no screen
uses it yet. It is a small, safe piece of work on a throwaway app, there to show that a ticket can go
from plan to finished with no person at the keyboard.

**Acceptance criteria**

- AC1 Tripling 7 gives 21. — **met**: the new test asserts 21 for 7. It failed when the calculation was broken on purpose, and the run on the restored calculation had no failures.
- AC2 The new automatic check passes, and so does the one that was already there. — **met, with one gap**: the
  module counted 11 tests and 0 failures. It doesn't say which tests ran, so that the existing check
  (`UT_SUB_Number_Double_Doubles`) was among them isn't proven. The new one was seen to run, because it was shown failing first.
- AC3 The app has no errors. — **met**: `mx check: The app contains: 0 errors.`, and the app built and started.
- AC4 Nothing that is in the app today has changed: its screens, who can see what, its data and its settings. —
  **met**: the only changed documents are the two new microflows.

## Summary of changes

```
ADDED NEW MICROFLOW MyFirstModule.SUB_Number_Triple:
this does the calculation $Number * 3 on the Integer it is given and returns the Integer result in order to triple a number

ADDED NEW MICROFLOW MyFirstModule.UT_SUB_Number_Triple_Triples:
this does a call of SUB_Number_Triple with 7, reports the answer and asserts it is 21 in order to prove the calculation is right
```

Nothing in the app calls the new calculation except its test, as the ticket asked.

**Choice made while building:** Studio Pro laid out both flows itself, so their shapes don't sit in exactly the same
places as the existing pair's. The plan had said to copy that layout; Studio Pro 11.17's own rules forbid setting positions.

**Change lists:** this summary, the reviewer's list and the app's uncommitted changes agreed on the same two microflows.

## Deploy checklist

none

## Review

Level 2, chosen by the run: two small new microflows that follow an existing pattern, covered by a unit test. One
fresh reviewer: no blockers, nothing to fix.

## QA

```
ERROR CHECK  started: http://localhost:8233/ answered 200 after 16 s; mx check: The app contains: 0 errors.
UNIT TESTS   11 by the module's count, 0 failures, after the review; which tests ran is unproven (no proof endpoint)
CHECKS       RESULT nothing here stops the commit (lint is off and the project has no checks of its own)
WHO SEES     no page written
SCREENS      NOT RUN: no screen changed, and this project turns off signing in as each role (roleScreens is false)
DESIGN       no design page: no screen changes
STYLE REACH  no theme change
NEW TESTS    SHOWN RED MyFirstModule.UT_SUB_Number_Triple_Triples -- One or more assertions failed (calculation changed to $Number * 2, then put back)
NOT CHECKED  that UT_SUB_Number_Double_Doubles itself ran
NOT RE-RUN   none
```

**Demo:** none: nothing a user sees changes.

## Commit

`a04fea54f9141b875ff40e77e610ec3141f1c0e6`, pushed to `ticket/PROOF-11170-1224192151`. Not merged to `main`.

`SET ASIDE 50 generated file(s)`: Studio Pro rewrote these action files by itself, with the hand-written code in them
unchanged, so the commit leaves them out. Copies are in
`C:\Users\josh52\AppData\Local\prove-version\11.17.0\hands-off\.claude\state\autonomous\tickets\PROOF-11170-1224192151-set-aside`.

- `javascriptsource/datawidgets/actions`: Reset_All_Filters.js, Reset_Filter.js, Set_Filter.js
- `javascriptsource/nanoflowcommons/actions`: Base64Decode.js, Base64DecodeToImage.js, Base64Encode.js, CallPhoneNumber.js, ClearCachedSessionData.js, ClearLocalStorage.js, DraftEmail.js, FindObjectWithGUID.js, GenerateUniqueID.js, Geocode.js, GetCurrentLocation.js, GetCurrentLocationMinimumAccuracy.js, GetGuid.js, GetObjectByGuid.js, GetPlatform.js, GetRemoteUrl.js, GetStorageItemObject.js, GetStorageItemObjectList.js, GetStorageItemString.js, GetStraightLineDistance.js, HideProgress.js, IsConnectedToServer.js, NavigateTo.js, OpenMap.js, OpenURL.js, RefreshEntity.js, RefreshObject.js, Reload.js, RemoveStorageItem.js, RequestLocationPermission.js, ReverseGeocode.js, SendTextMessage.js, SetStorageItemObject.js, SetStorageItemObjectList.js, SetStorageItemString.js, Share.js, ShowConfirmation.js, ShowProgress.js, SignIn.js, SignOut.js, StorageItemExists.js, TimeBetween.js, ToggleSidebar.js, Wait.js
- `javascriptsource/webactions/actions`: TakePicture.js
- `javasource/feedbackmodule/actions`: ValidateEmail.java, XSS_Sanitizer.java

Process lesson: `run.md` Phase A step 4 tells a run to set the plan's Status to "plan, awaiting approval on the review page", but the approval hook refuses that phrase in a plan file → goes to: skill (proposed edit: make step 4 say `plan, awaiting approval`, as the plan template does; not made)
