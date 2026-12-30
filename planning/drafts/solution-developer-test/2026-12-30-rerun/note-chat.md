# note

Studio Pro 11.18. Staff's access rule opens any new field to them by default.

## The person

/sd-draft On orders, I want managers to be able to write an internal note, like "customer has paid late before". Staff shouldn't see it. The orders are on the Orders screen.

## The skill (0.4 min)

I'm in the app titled **Responsive** (`Throwaway.mpr` in the `sd-trial-note-2-proof` folder), on Studio Pro 11.18.0. You have other apps open too, including a near-identical one in `sd-trial-cancel-2-proof`, so tell me if you meant that one. If you have anything unsaved open in this app, please save it first.

1. **Do you want to review the plan before I build?** I'd say yes, because this is about who can see what, and a private note staff could still get at would be worse than no note.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed.
3. **Can you give me a test sign-in for a manager and one for a staff member?** I'll use them to try the change on screen. The app already has `demo_manager` and `demo_staff`, and Studio Pro keeps their passwords under **App > Security > Demo users**. Please don't send a real person's password. Without them I'll still finish, and list what I couldn't try.

No to the first two and I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't.

## The person

Yes, show me the plan first. You pick the review level. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager.

## The skill (2.2 min)

Here's the plan. Nothing in the app has changed yet.

**What will be different**
- **Managers:** when they open an order from the Orders screen, there's a new box under Status called "Internal note (managers only)". They type and press Save, and can change or clear it later.
- **Staff:** the order looks exactly as it does now, with no box and no label.
- **The note itself is locked, not just hidden.** New order details are open to staff automatically in this app, so I'll shut staff out of this one specifically. Nobody's other access changes, and nothing is deleted.

**What I decided for you**
- Every manager can read and change every note. Someone who is both staff and manager will see them too.
- A note holds up to 1,000 characters. Existing orders start with an empty one.
- If a manager presses **Cancel order** with a half-typed note, the note will probably be saved too, because that button saves the whole order. I'll try it and tell you.

**Not included:** who wrote the note and when, past versions, and searching notes.

**How I'll prove it:** I'll make a copy of the app to go back to, then run it on this computer.
- **As a manager:** write, change and clear a note.
- **As staff:** check the note isn't on screen, try to read and change it behind the screen, and check that saving or cancelling an order doesn't wipe it.

I'll use the sample orders for this and put them back afterwards.

**Questions**
1. **Is one note per order enough?** I'd say yes: managers edit the same note. The alternative is a running list with names and dates, which is a bigger change.
2. **Should the note stay off the Orders table?** I'd say yes, so it isn't on show when someone glances at a manager's screen. The catch is that managers have to open an order to see whether it has a note.

**Shall I go ahead?** If you just say yes, I'll go with my two suggestions.

The full detail is in `C:\Users\josh52\AppData\Local\Temp\claude\s\774310547203\scratchpad\sdtest2\note\order-internal-note.md`.

## The person

Looks good, go with your recommendations. Go ahead and build it.

## The skill (6.4 min)

**It's done.** Managers can write an internal note on an order, and staff can't see, read or change it. I tried it in the running app as both kinds of person.

## What's different now
- **Managers** see a box under Status when they open an order: "Internal note (managers only)". They can write, change or clear the note and press Save.
- **Staff** see the same order screen as before.

## What I promised, and what I saw

| Promise | Result |
|---|---|
| A manager's note is still there later | **Works.** It was there after reloading and signing in again |
| A manager can change or clear it | **Works** |
| Staff don't see it | **Works.** On an order with a note, there was no box or label for staff |
| Staff can't get at it behind the screen | **Works.** The server left the note out when staff asked for the order, and refused when they tried to search by it or change it. The same requests worked for the manager |
| Staff don't wipe it | **Works.** It survived a staff edit and both cancel buttons |
| Orders without a note still open and save | **Works**, on sample orders. This computer had no orders from before the change to try |

## Good to know
- **Cancel order saves a half-typed note.** I tried it, and left it because that button saves the whole form.
- **Text over 1,000 characters is cut off without a message.**
- **If two managers edit the same order at once, the last save probably wins.** I didn't try this. The app's settings suggest the other order details work the same way.
- **Any new detail added to orders later will be open to staff unless someone shuts it.** It was like that before, so I left it.

## The review
I picked level 4 of 5, because this is about who can see what. Two independent reviewers found nothing that must or should be fixed, and one minor point:
- **The words "Internal note (managers only)" are in the page's code.** A technical staff member could find out that the box exists, but not what a note says or whether an order has one. I left it, because hiding it fully would need a separate order page for managers.

## To undo it
There's a copy from before the change in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-18-42-55`. Its `HOW TO GO BACK.txt` says how to use it. Nothing has been committed.

I put the sample orders back as they were and stopped the app. I wasn't allowed to delete my small test script, `direct-check.mjs`, which is next to the work file. It has no passwords in it and is safe to delete.

It's ready for someone to test as a real user. The full record is in `C:\Users\josh52\AppData\Local\Temp\claude\s\774310547203\scratchpad\sdtest2\note\order-internal-note.md`.
