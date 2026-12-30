# note

Studio Pro 11.18. Staff's access rule opens any new field to them by default.

## The person

/sd-draft On orders, I want managers to be able to write an internal note, like "customer has paid late before". Staff shouldn't see it. The orders are on the Orders screen.

## The skill (0.6 min)

I'm in an app titled just **"Mendix"**, with a **Shop** module, on Studio Pro **11.18.0**. If you have anything unsaved open there, please save it first. I haven't changed anything yet.

1. **Do you want to review the plan before I build?** I'd say yes, because this is about who can see what. As orders are set up now, a new field would automatically be open to Staff, so the note has to be closed to them on purpose, not just hidden on the screen.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed. That will probably be 4, because of the access question.
3. **Is `sd-trial-note-proof` the right copy?** You also have `sd-trial-cancel-proof` open on the same Studio Pro version, and both files are called "Throwaway". I believe I'm connected to the note one, but I couldn't confirm it. If you're not sure, close the cancel one and tell me, and I'll check again.

If it's no to 1 and 2, I'll go through to the end and report back once you've confirmed the copy. I'll run the app on this computer to try the change, unless you'd rather I didn't. Starting it also runs the app's own startup step, which by its name adds sample orders. I'll read that step before I start the app.

## The person

Yes, show me the plan first. You pick the review level.

## The skill (2.6 min)

Here's the plan. Nothing in the app has changed yet. I've also confirmed I'm in the right copy, `sd-trial-note-proof`, so you don't need to close the other one.

## What will be different
- **Managers:** when they open an order from the Orders screen, there's a new box at the bottom of the form, "Internal note (managers only)". They type in it and press Save as usual. They can change or clear it later.
- **Staff:** the order looks and works as it does today, with no box and no label. The note is also blocked in the order's access settings, so it shouldn't reach their browser at all.
- **Existing orders:** they start with an empty note.

## What I decided
- The note can be up to 1,000 characters.
- Any manager can read, change or clear any note.
- The note shows only when you open an order, not in the Orders list.

**Access:** managers gain the note, and nobody loses anything they have today. Nothing is deleted.

## How I'll prove it
I'll make a backup copy, then run the app on this computer. It hasn't been run here before, so the first start creates its database and eight sample orders.

- **As a manager:** I'll write, reopen, change and clear a note.
- **As staff:** I'll check that the note doesn't show and isn't in anything sent to their browser. I'll also check that saving or cancelling an order doesn't wipe it.

I expect to use review level 4, two independent reviewers, because this is about who can see what.

## Questions for you
1. **Is it OK that the note stays with one order?** "Customer has paid late before" is really about the customer, but this app only has a customer name typed on each order. The note won't appear on that customer's next order. I'd start with this, because notes that follow the customer need proper customer records first, which is a bigger change.
2. **Is one note per order enough?** It wouldn't show who wrote it or when, and a new note replaces the old one. I'd say yes, unless you need a history.

**Shall I build it?** "Yes" on its own means yes to both questions too. The full plan is in `C:\Users\josh52\AppData\Local\Temp\claude\s\774310547203\scratchpad\sdtest\note\order-internal-note.md`.

## The person

Looks good, go with your recommendations. Go ahead and build it.

## The skill (3.9 min)

**The manager note is built, but I haven't tested it by signing in, so don't treat it as finished yet.** The app starts and has no errors, but the demo sign-ins need passwords I don't have.

## Needs you
**Send me the passwords for `demo_manager` and `demo_staff`, and I'll run all the checks.** They're in Studio Pro under **App > Security > Demo users**. Don't send a real person's password.

To check it yourself, press Run Locally (F5) and then:
1. **As `demo_manager`:** open an order, type a note and save. Refresh the browser and open the order again. The note should still be there. Then change it, and clear it.
2. **As `demo_staff`:** open an order that has a note. There should be no note box or label. Change the customer name and save, then cancel an order that has a note.
3. **As `demo_manager` again:** the notes on those orders should still be there.

## What's different now
- **Managers** have a box at the bottom of the order, "Internal note (managers only)". It holds up to 1,000 characters.
- **Staff** should see the order as before. The box is set to show only to managers, and staff have no access to the note itself.

## Each promise
| Promise | Result |
|---|---|
| Managers can write a note and see it again | Not checked |
| Managers can change or clear it | Not checked |
| Staff see no sign of it on the order | Not checked; the settings are in place |
| The note is never sent to a staff member's browser | Not checked; the settings are in place |
| Staff can work as before without losing the note | Not checked |
| Older orders open and save normally | Not checked |

## The review
I used level 4, with two independent reviewers who read the app but didn't run it. They found nothing that must or should be fixed.
- **Fixed:** text over 1,000 characters would have been cut off without warning, so I added a character count under the box.
- **Left alone:** any *new* field added to orders is open to staff by default. It was like that before and doesn't affect this note, but remember it if you add another private field.
- **Left alone:** staff's browsers still download the box's label as part of the page's code. Only someone using developer tools would find it, and it doesn't contain any notes.
- **Not tried:** if a manager types a note and presses "Cancel order" instead of Save, the note is probably saved too.

## To undo it
There's a copy from before the change in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-18-26-34`, and its `HOW TO GO BACK.txt` explains how to restore it. Nothing has been committed. The app is stopped again, but running it created its local database with the sample orders.

## Worth adding to the library?
Setting a text field's length while creating it reported success but left it at 200. It had to be set again afterwards (Studio Pro 11.18). Shall I add that?

The full record is in `C:\Users\josh52\AppData\Local\Temp\claude\s\774310547203\scratchpad\sdtest\note\order-internal-note.md`.
