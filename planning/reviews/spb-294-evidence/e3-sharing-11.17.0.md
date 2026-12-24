# Studio Pro 11.17.0: what works

Run 2026-12-24T14:50:12.928Z on throwaway-11.17.0, suite commit cb5be167. **Not finished**: the parts marked not run are still to do (--resume, or --parts).

5 pass, 0 fail, 0 not possible, 67 not run.

## Opening and looking at the app

| Check | Result | What Studio Pro said |
|---|---|---|
| Opens on its own port and answers | **not run** | not reached in this run |
| The connection is one of the two kinds the suite knows | **not run** | not reached in this run |
| Lists the app's modules | **not run** | not reached in this run |
| Finds a module's documents | **not run** | not reached in this run |
| Reads a domain model in full | **not run** | not reached in this run |
| Reads a microflow | **not run** | not reached in this run |
| Reads a page | **not run** | not reached in this run |
| The error check takes a form the suite knows, and a clean app reads as clean | **not run** | not reached in this run |
| Studio Pro's own command-line check agrees the app is clean | **not run** | not reached in this run |

## Changing the app

| Check | Result | What Studio Pro said |
|---|---|---|
| Makes a module | **not run** | not reached in this run |
| Makes an entity with attributes | **not run** | not reached in this run |
| Makes a module role | **not run** | not reached in this run |
| Makes an association | **not run** | not reached in this run |
| Changes something already there | **not run** | not reached in this run |
| Whether a change is on disk at once is known | **not run** | not reached in this run |
| A wrong change is refused, and changes nothing | **not run** | not reached in this run |
| The suite's delete removes a microflow and its check agrees | **not run** | not reached in this run |
| No errors afterwards, inside and out | **not run** | not reached in this run |

## Finding errors

| Check | Result | What Studio Pro said |
|---|---|---|
| A real error is reported, on the right document | **not run** | not reached in this run |
| The command-line check finds the same one | **not run** | not reached in this run |
| Once put right, it reads as clean again | **not run** | not reached in this run |

## Who can see what

| Check | Result | What Studio Pro said |
|---|---|---|
| Changes one member's rights | **not run** | not reached in this run |
| Changes the rights new members get | **not run** | not reached in this run |
| Turns creating off | **not run** | not reached in this run |
| Turns deleting on | **not run** | not reached in this run |
| Changes which rows a role sees | **not run** | not reached in this run |
| Gives a rule to one more role | **not run** | not reached in this run |
| Takes a role off a rule | **not run** | not reached in this run |
| Adds a rule | **not run** | not reached in this run |
| Removes a rule | **not run** | not reached in this run |
| How much of this the connection takes matches a level the suite knows | **not run** | not reached in this run |

## Building microflows

| Check | Result | What Studio Pro said |
|---|---|---|
| A new flow keeps its return type | **not run** | not reached in this run |
| A new flow's steps stand in order, left to right | **not run** | not reached in this run |
| Whether a retrieve can take a range is known | **not run** | not reached in this run |
| Every kind of step builds, and reads back as asked | **not run** | not reached in this run |
| No errors in what was built | **not run** | not reached in this run |
| A queued call to a flow that returns a value is refused before anything is written | **not run** | not reached in this run |

## Background work: queues and timed jobs

| Check | Result | What Studio Pro said |
|---|---|---|
| Makes and changes a queue | **not run** | not reached in this run |
| Puts a call on it with a retry, and takes it off | **not run** | not reached in this run |
| Makes and changes a timed job | **not run** | not reached in this run |
| Deletes both; the flow that used the queue stays | **not run** | not reached in this run |
| No errors afterwards | **not run** | not reached in this run |

## JSON structures and mappings

| Check | Result | What Studio Pro said |
|---|---|---|
| Makes a JSON structure from a sample | **not run** | not reached in this run |
| Makes the import and export mappings, with their entities | **not run** | not reached in this run |
| Studio Pro's own check finds no errors | **not run** | not reached in this run |

## Pages, layouts, snippets and Java actions

| Check | Result | What Studio Pro said |
|---|---|---|
| Changes a page, and keeps the rest of it as it was | **not run** | not reached in this run |
| Makes a snippet over the connection | **not run** | not reached in this run |
| Makes a layout over the connection | **not run** | not reached in this run |
| Makes a Java action over the connection | **not run** | not reached in this run |
| No errors afterwards | **not run** | not reached in this run |

## The suite's watch over a live session

| Check | Result | What Studio Pro said |
|---|---|---|
| A session's start says which app and version it's on | **not run** | not reached in this run |
| After a change, the session can't finish until it is checked | **not run** | not reached in this run |
| Once checked, it can | **not run** | not reached in this run |
| A change meant for another app is refused | **not run** | not reached in this run |
| A direct commit is let through only where it's proven | **not run** | not reached in this run |

## Running the app and its tests

| Check | Result | What Studio Pro said |
|---|---|---|
| Starts the app, and it answers | **not run** | not reached in this run |
| Runs the unit tests, and they pass | **not run** | not reached in this run |
| With the tested flow broken, the same test fails | **not run** | not reached in this run |
| Stops the app | **not run** | not reached in this run |
| Compiles the app's Java over the connection | **not run** | not reached in this run |

## Saving, and sharing work

| Check | Result | What Studio Pro said |
|---|---|---|
| Saves, and the change is on disk | pass | on disk 10 s after the change, before the save was pressed; the save then said: not confirmed: C:\Users\josh52\Mendix\throwaway-11.17.0\Throwaway.mpr didn't change after two saves by Ctrl+S (fallback: File > Save All* is disabled) (nothing was unsaved, or the save didn't go through). Name it in your report as not confirmed and carry on; don't ask Josh to save |
| Commits and sends to the server, with Studio Pro's note on the commit | pass | committed and pushed through Studio Pro's connection (Committed successfully. Push succeeded.) \| committed 1d6b59992b on main; pushed; main at 1d6b59992b; level with the server; Studio Pro note: yes \| (no sign-in is saved for this Windows user: 4 Sign In box(es) declined) |
| Brings in a colleague's work | pass | updated \| pulled 1 commit(s); main at 88aacbb573; nothing pushed; Studio Pro note: yes \| (no sign-in is saved for this Windows user: 2 Sign In box(es) declined) |
| Sends a commit made earlier | pass | pushed through Studio Pro's connection (Push succeeded.) \| pushed 1 commit(s) on main \| (no sign-in is saved for this Windows user: 2 Sign In box(es) declined) |
| Whether Studio Pro commits and sends without its window is known | pass | Committed successfully. Push succeeded. (with 4 Sign In box(es) declined by this test; a session would have been held up by it until someone answered) |

## Turning a microflow into a nanoflow and back

| Check | Result | What Studio Pro said |
|---|---|---|
| A microflow becomes a nanoflow | **not run** | not reached in this run |
| And a microflow again, with its steps | **not run** | not reached in this run |

## Two people's changes at once

| Check | Result | What Studio Pro said |
|---|---|---|
| Work on different things is put together and sent | **not run** | not reached in this run |
| Work on the same thing is caught: nothing is sent, the file is named, and my change is still here | **not run** | not reached in this run |

## Two apps open at once

| Check | Result | What Studio Pro said |
|---|---|---|
| A second app opens beside the first | **not run** | not reached in this run |
| Each keeps its own port and its own app | **not run** | not reached in this run |
| The first still answers when the second is closed | **not run** | not reached in this run |

## Suggested row

```js
"11.17.0": {
  "connection": null,
  "errorCheck": null,
  "savesWrites": null,
  "sideBySide": null,
  "accessRules": null,
  "returnType": null,
  "position": null,
  "retrieveRange": null,
  "directCommit": true,
  "moduleUpdate": null,
  "handsOff": null
},
```

Nothing this run learnt differs from the table.

Not learnt here, so null: connection, errorCheck, savesWrites, sideBySide, accessRules, retrieveRange, moduleUpdate (marketplace-update's own proof (it needs the Marketplace)), handsOff (SPB-278's run).

Test app put back: checkout, branches, remote and the app's own database are as found (cb75a648); Studio Pro's built files are its own to rewrite
