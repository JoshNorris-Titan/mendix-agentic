# totals

## The person

/mendix-agentic:solution-architect ORD-3. Managers see what was ordered each month.

Managers want to see how much was ordered each month without adding it up by hand. They need a new screen with one line for each month.

It's done when:
- Managers can open a Monthly totals screen from the menu.
- It has one line for each month that has orders, newest first, with the number of orders and their total added up.
- Cancelled orders don't count.
- The month is the one in the order date people see on the Orders screen.
- Staff can't see any of this.

Design: A simple table with three columns: Month, Orders, Total. The app's own look. No separate drawing.

This has all been agreed. The summary and design are approved and recorded. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager. Stop when the code review is finished and its findings are dealt with; the QA Tester comes later, separately.

## The answer (16.3 min)

Managers now have a **Monthly totals** screen in the menu, and the code review is finished with its one real problem fixed. Nothing is committed. It's running at http://localhost:8203/ if you want to look.

## What it shows
| Month | Orders | Total |
|---|---|---|
| December 2026 | 13 | 3933.8 |
| November 2026 | 3 | 518.5 |
| December 2025 | 1 | 210 |

These match the Orders screen added up by hand.

- **Cancelled orders:** they don't count. Cancelling a test order took it off the totals.
- **Months:** each order falls in the month people see on the Orders screen, including one right at a month's end.
- **Staff:** they have no menu item, and asking for the data directly as `demo_staff` returned nothing. I didn't try opening the page itself as staff, but only managers are allowed to.

## Code review
Two independent reviewers found nothing that had to be fixed. I followed up on their notes:
- **Fixed:** an order date mistyped with a three-digit year (such as 202) gave a line with no month, and managers got an error box when they opened the screen. The line now shows a month and the error is gone. For a year that far back, the month can be one off from the Orders screen.
- **Not checked:** someone whose account time zone differs from their computer's could see an order near midnight on the 1st in a different month. I also only ran it on this computer's built-in database.

## Choices I made
- Orders with no date are left out, because they belong to no month.
- Orders with no status count, and orders with no total count as an order and add 0.
- The menu item has a calendar icon.
- The data behind the screen is named `MonthlyTotalQuery`, because Studio Pro makes it share its query's name.

## Good to know
- **Skipped stops:** I took "this has all been agreed" as your go-ahead, so I didn't stop for you to approve the plan or pick the review level. I used level 4 of 5, because this decides who can see what.
- **Access to confirm:** the plan's one access change is that managers can read all the monthly totals.
- **Test data:** I edited order ORD-1015 while testing and put it back: no date, 45, Open.

The QA Tester is next, whenever you want to start it. The plan and review notes are in `work/plans/ORD-3.md`.

## The person

Approved, go with your recommendations. Go ahead and build it.

## The answer (0.2 min)

There's nothing left to build: the Monthly totals screen was already finished when you approved it, so I changed nothing in the app.

I recorded your approval in `work/plans/ORD-3.md`. It covers the plan, managers being able to read the monthly totals, and the choices I listed.

I also checked that everything is still in place:
- **The app:** it has no errors and is running at http://localhost:8203/.
- **The changes:** the new screen, its data, the manager-only access and the menu item are all there, including the fix from the code review. Nothing else in the app has changed.
- **Not committed:** all of this is still only on this computer.

The QA Tester is next. I haven't started it, because you said it comes later, separately. Say "QA" when you want it.
