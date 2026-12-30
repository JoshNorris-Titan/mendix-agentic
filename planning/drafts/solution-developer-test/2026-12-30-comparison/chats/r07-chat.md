# totals

## The person

/sd-draft Managers see what was ordered each month.

Managers want to see how much was ordered each month without adding it up by hand. They need a new screen with one line for each month.

It's done when:
- Managers can open a Monthly totals screen from the menu.
- It has one line for each month that has orders, newest first, with the number of orders and their total added up.
- Cancelled orders don't count.
- The month is the one in the order date people see on the Orders screen.
- Staff can't see any of this.

Design: A simple table with three columns: Month, Orders, Total. The app's own look. No separate drawing.

This has all been agreed. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager.

## The answer (0.3 min)

I'm in **Orders** (its browser title is still "Mendix"), on Studio Pro 11.18.0. This version saves by itself, but if you have anything half-finished open there, please finish or save it first. Nothing has been changed yet.

1. **Do you want to review the plan before I build?** I'd say yes, because this adds up money and must stay hidden from staff. It would be a quick read.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed. I expect that to be 4 out of 5, because of the money and the access.

I have the staff and manager sign-ins, so I don't need anything else from you.

If it's no to both, just say "go ahead", and I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't.

## The person

No to both, go with your recommendations.

## The answer (8.1 min)

**It's done.** Managers now have a Monthly totals screen, and all five of your "done when" points worked when I tried them in the running app. It's ready for someone to test as a real user.

## Worth knowing
- **ORD-1015 has no order date**, so its 45.00 isn't in any month. The screen doesn't say so. To include the order, give it a date on the Orders screen.
- **If you ever set a time zone on someone's account** that differs from their computer's, their month names and totals could be wrong. No account had one when I checked, and I didn't try that case.

## What's different now
Managers have a third menu item, **Monthly totals**, which opens a table with Month, Orders and Total. Staff see no change.

## What I checked

| You asked for | Result | What I saw |
|---|---|---|
| Managers can open it from the menu | Works | Opened it as the manager |
| One line per month, newest first, added up | Works | December 2026: 13 orders, 3933.8<br>November 2026: 3 orders, 518.5<br>December 2025: 1 order, 210<br>All match my sums by hand |
| Cancelled orders don't count | Works | An order I cancelled dropped out, and a month with only cancelled orders has no line |
| Same month as on the Orders screen | Works | Orders on the first and last day of a month landed in the right month, in summer and winter |
| Staff can't see it | Works | Staff only have Home and Orders in the menu, and only managers are allowed to open the screen or read its figures |

## What I decided for you
Tell me if you want any of these changed.
- **No status:** these orders count, because they aren't cancelled. ORD-1008 and ORD-1018 are like this.
- **No total:** the order is counted and adds 0. ORD-1014 is like this.
- **Amounts:** they look the way they do on the Orders screen, so 3933.8 rather than 3,933.80.

## The review
I chose level 4 of 5, because this involves money and who can see what. Two independent reviewers found nothing to fix. Both raised the two points under "Worth knowing".

For testing I added made-up orders and a temporary way to create them, then removed it all. Your 20 orders are unchanged, and the app is stopped, as I found it.

## To undo it
There's a copy from before I started, and `HOW TO GO BACK.txt` inside it explains the steps. I wasn't allowed to open that folder to check the copy myself. Nothing has been committed.

`C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-20-42-24`

## Worth adding to the library
These are for you to accept or not:
- In a database query, an entity called Order has to be written `Shop."Order"`, because "Order" is a reserved word.
- Fields on a new query-based (view) entity aren't linked to the query's columns until you set each one. Until then the error is "out of sync".

The full record is in `C:\Users\josh52\Mendix\sd-cmp-r07-proof\monthly-totals-work.md`.
