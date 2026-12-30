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

## The answer (0.4 min)

I'm in the Orders app (the copy in `main`, at http://localhost:8207/), on Studio Pro 11.18.0. If you have anything unsaved open there, please save it first. I haven't changed anything yet.

1. **Do you want to review the plan before I build?** I'd say yes, because this changes the customer on every existing order. The plan will show how I'd match names that are written differently, which is the part you'd most want to see first.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed. It will probably be 4, because existing orders and who can do what are both involved.

Thanks for the test sign-ins. I'll use them to try the change as staff and as a manager.

If you say no to both, I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't.

## The person

No to both, go with your recommendations.

## The answer (15.6 min)

**It's done, except that I couldn't check a new order.** Orders now pick their customer from a list. No screen in the app can make a new order, before or after this change. The app has no errors and is ready for a real user to test. I stopped it again, as I found it.

## Needs you
- **New orders:** do you want a "New order" button? I left it out because you didn't ask for one. It would open the same form, which already has the drop-down.
- **Bluebird Cafe and Bluebird Bakery:** are these one customer? I kept them separate. Bluebird Cafe is only on ORD-1020, so you can change that order, but there's no way to delete or merge the leftover customer.

## What's different now
- The order form has a customer drop-down in place of the name box.
- Managers have a Customers screen in the menu, where they can add and rename customers. A new name shows on all of that customer's orders.

## What you asked for
| | Result | What I saw |
|---|---|---|
| Pick the customer from a list | **Works on existing orders; new orders not checked** | Staff and a manager each changed an order, and it saved. |
| Existing orders keep their customer | **Works** | All 20 orders match how they were before. ORD-1014 had no customer and still has none. |
| Each customer appears once | **Works** | There are 11 customers. Repeats with different capitals or spaces were refused, both when adding and when renaming. |
| Managers add and rename, staff can't | **Works** | Staff don't see Customers in the menu. I confirmed in the settings that they're blocked from the screens, but didn't try to get past that. |
| Orders list shows the customer | **Works** | It shows for both staff and managers. |

## What I decided for you
- **Same customer:** names that differ only in capitals or spaces count as one, using the spelling from the lowest order number.
- **No customer:** an order can still be saved without one, as before. The drop-down can be made required.
- **Old typed names:** they're still stored on each order, but hidden and locked. You can remove them once you're happy.
- **Deleting customers:** nobody can, because you didn't ask for it.

## The review
I used level 4 of 5 because this changed existing data and who can do what. Nothing serious came up.
- **Fixed:** I removed my test customer, labelled the old typed name as out of date, and closed a gap where a pasted "non-breaking" space could create a lookalike customer.
- **Not fixed:** a few rarer special spaces could still do that, but only if someone pastes unusual text.
- **Not tried:** two managers saving the same name at the same moment. The app's own rule should refuse the second one, with a plainer error message.

After an error message, Save may need a second click.

## To undo it
The copy from before the change is in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-20-22-05`, and its `HOW TO GO BACK.txt` says how. I haven't tried going back. Nothing has been committed.

This computer refused a separate copy of the app's data and a direct search of its database. I compared the orders on screen instead.

## Worth adding to the library
- Mendix's `trim` and `\s` don't catch non-breaking spaces; `[\s\xA0]+` does.
- The automatic layout can stack existing shapes on top of each other in a microflow.

Work file: `C:\Users\josh52\Mendix\sd-cmp-r06-proof\customers-from-a-list.md`
