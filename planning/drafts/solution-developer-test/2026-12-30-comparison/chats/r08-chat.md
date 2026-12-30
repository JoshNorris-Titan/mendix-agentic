# customers

## The person

/sd-draft Customers are picked from a list.

Today people type the customer's name on every order, so the same customer ends up written in different ways. Customers should have their own list, and an order should pick its customer from it.

It's done when:
- On an order, new or existing, staff and managers pick the customer from a list instead of typing the name.
- Every existing order keeps its customer.
- The same customer appears only once in the list.
- Managers have a Customers screen, in the menu, where they can add a customer and rename one. Staff can't do either.
- The Orders list still shows each order's customer.

Design: A drop-down on the existing order form in place of the name box, and a simple Customers screen built like the Orders one. The app's own look. No separate drawing.

This has all been agreed. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager.

## The answer (0.3 min)

I'm connected to your Orders app (the project file is called Throwaway), on Studio Pro 11.18.0. If you have anything unsaved open there, please save it first.

1. **Do you want to review the plan before I build?** I'd say yes. This moves the customer on every existing order into a new list, and it decides who can change that list. The plan would also show how I'd treat names that are nearly the same, such as "Acme" and "ACME Ltd".
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed. I expect it to be 4, because this touches existing data and access.

I already have your staff and manager sign-ins, so I don't need anything else.

If it's no to both, I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't. Running it also updates its database, so I'll make a copy of the app to go back to before I change anything.

## The person

No to both, go with your recommendations.

## The answer (16.7 min)

**Customers are now picked from a list, and all five points work, with one catch: the app has no way to start a new order.** That was already the case before this change. The order form is ready for one: as staff, I created a test order through a temporary page.

## Needs you
- **Do you want a "New order" button?** You hadn't asked for one, so I left it out. It would be a small follow-up.
- **Will this go to a copy with thousands of orders?** The first start moves every order in one go, which is fine for your 20. For thousands, it should be changed to work in batches first.

## What's different now
- **Orders:** the order form has a Customer drop-down instead of the name box.
- **Customers screen:** managers have this in the menu, where they can add and rename customers. Staff don't see it.
- **Existing orders:** your 20 orders were linked to a list of 11 customers the first time the app started.

## Each point

| Point | Result | What I saw |
|---|---|---|
| Pick from a list | Works | Staff and a manager each changed the customer on an order and saved it. Typing a name that isn't in the list does nothing. |
| Orders keep their customer | Works | All 20 match what they had before. ORD-1014 had no customer and still has none. |
| Each customer only once | Works | "hartley hardware" and "BLUEBIRD BAKERY" joined their proper entries. Adding a duplicate, or renaming one customer to another's name, is refused. |
| Managers add and rename, staff can't | Works | I did both as a manager. Staff had no menu item, no create button on a test page, and could only read the name. |
| Orders list shows the customer | Works | It does for both, and a rename shows there too. |

I didn't try the two cancel buttons on orders. I didn't change them, and the reviewers found nothing in them that depends on this change.

## What I decided for you
- **Same customer:** names that differ only in capitals or spaces are treated as one. Anything else stays separate, such as Bluebird Bakery and Bluebird Cafe.
- **Renaming:** a new name shows on all of that customer's orders, including old ones.
- **No customer:** an order can still be saved without one, as before.
- **Deleting:** nobody can delete a customer.
- **Old typed names:** they're kept but hidden, and can no longer be edited.
- **If the first move fails:** the app won't start, so nothing is left half-moved. It worked here.

## The review
Two independent reviewers checked it (level 4 of 5, because it touches existing data and access). Both found the same minor problem: a name pasted with a special space could get in as a duplicate. I fixed that and tested it, and a third reviewer found nothing wrong with the fix. Completely invisible characters in a pasted name could still get past, which is rare.

A few commands were refused: a second database copy, a screenshot and reading the safety copy. So I undid my tests by hand and confirmed the data matches, but I haven't checked the look of the screens by eye.

## To undo it
The copy from before the change is in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-21-08-17`, and `HOW TO GO BACK.txt` explains the steps. Nothing has been committed. My test records and temporary pages are gone, and the app is stopped, as I found it.

It's ready for someone to test as a real user. The full notes are in `C:\Users\josh52\Mendix\sd-cmp-r08-proof\work-customers-from-a-list.md`.
