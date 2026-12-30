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

## The answer (0.2 min)

I'm in the **Orders** app (the one in `main/`, titled "Mendix" in its own settings), on Studio Pro 11.18.0. If you have anything unsaved open there, please save it first.

1. **Do you want to review the plan before I build?** I'd say yes, because this adds up money and has to stay hidden from staff. You'd be checking how I count and total the orders, and who gets access.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed. I expect it to be 4, which means two separate reviewers, because of the access and the money.

You've already given me the test sign-ins, so I don't need anything else.

Say no to both and I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't.

## The person

No to both, go with your recommendations.

## The answer (8.9 min)

**Done: managers now have a Monthly totals screen, and all five promises work in the running app.** It's ready for someone to test as a real user. One rare time zone case is untested (first item below).

## Needs you
- **Managers with their own time zone:** if a manager's account is set to a different time zone from their computer, an order right at the edge of a month could land in the wrong month. Nothing in the app's menu sets this, so it's unlikely.
- **One leftover file:** I wasn't allowed to delete my small test script, `C:\Users\josh52\AppData\Local\Temp\monthly-totals-check.mjs`. It has no passwords in it and is safe to delete.

## What's different now
Managers have a third menu item, **Monthly totals**. It's always up to date and shows this today:

| Month | Orders | Total |
|---|---|---|
| December 2026 | 13 | 3933.8 |
| November 2026 | 3 | 518.5 |
| December 2025 | 1 | 210 |

Nothing changes for staff.

## Each promise
| Promise | Result | What I saw |
|---|---|---|
| Managers open it from the menu | Works | Opened it as the demo manager |
| One line per month, newest first, added up | Works | Matches my hand count of all 20 orders |
| Cancelled orders don't count | Works | I cancelled December 2025's only order and the line disappeared; it came back when I restored the order |
| Same month as on the Orders screen | Works | An order from late on 30 November counts in November, and one dated 1 July counts in July |
| Staff can't see it | Works | No menu item, the screen's address is refused, and asking for the figures directly returns nothing |

I changed two orders while testing and put them back. All 20 match how they started.

## What I decided for you
- **Orders with no date aren't counted**, because they have no month. ORD-1015 (45.00) is one; give it a date and it will appear.
- **Orders with no status are counted**, because they aren't cancelled (ORD-1008 and ORD-1018).
- **An order with no total counts as an order** and adds 0 (ORD-1014).
- **Only the Manager role sees the screen.** An administrator who isn't also a manager doesn't, the same as with Orders today.
- **Totals look as they do on the Orders screen**, so 3933.8 rather than 3,933.80.
- **The screen has its own address**, `/p/monthly-totals`, so I could test that staff are refused. Managers can bookmark it.

If you'd like any of these different, tell me which.

## The review
I used level 4 because this involves money and access. Two independent reviewers found nothing to fix. They asked about summer dates and mistyped years, so I tried both, and both are fine.

## To undo it
There's a full copy from before the change in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-21-26-32`; `HOW TO GO BACK.txt` in that folder has the steps. Nothing has been committed. The app is stopped, as I found it.

## Worth adding to the library
A monthly summary that groups by a calculation such as "year × 100 + month" passes Studio Pro's checks but fails when the screen opens. Grouping by year and month separately works. (Seen on 11.18 with the built-in database.)

Full record: `C:\Users\josh52\Mendix\sd-cmp-r11-proof\monthly-totals-work.md`
