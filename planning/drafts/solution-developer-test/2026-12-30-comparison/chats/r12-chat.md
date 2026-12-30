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

## The answer (10.4 min)

Managers now have a **Monthly totals** screen in the menu, and the code review is finished with nothing blocking. It's saved in the app but not committed. QA is next.

## What I saw in the running app
| Month | Orders | Total |
|---|---|---|
| December 2026 | 13 | 3933.8 |
| November 2026 | 3 | 518.5 |
| December 2025 | 1 | 210 |

- **Figures:** these match the Orders screen added up by hand. An order from late on November 30 counts in November, as the Orders screen shows it.
- **Cancelled orders:** they don't count, and a month with only cancelled orders has no line. I tested this by editing ORD-1015, then put it back as it was.
- **Staff:** signed in as demo_staff, there is no Monthly totals in the menu. Only the manager role can open the screen or read its figures.

## What the review found
- **Who can see what:** no problems.
- **Figures:** one real limit. If a manager's account has a different time zone from their browser, orders could land in the wrong month or a line could show the wrong month name. The app has no default time zone, and no menu leads to the account screens where one could be set. I corrected the notes in the app but didn't change how it works.
- **Before you deploy:** leave the app's default time zone empty, and check that no manager's account has a different one set.

## Choices to know about
- **No status:** these orders count, because they aren't cancelled (ORD-1008 and ORD-1018).
- **No date:** these orders appear in no month (ORD-1015).
- **Number format:** totals look the way they do on the Orders screen, so 3933.8 rather than 3,933.80.
- **Internal name:** the new data is called `MonthlyTotalQuery`, because Mendix wouldn't let me rename it to something neater. Users never see it.
- **Stops I skipped:** you asked me to stop only after the review, so I didn't wait for you to approve the plan or pick the review level. I used level 4, with two reviewers. The plan includes one access change: managers get read-only access to the monthly figures.

The plan, with the review results, is in `work/plans/ORD-3.md`. The app is still running at http://localhost:8213/.

## The person

Approved, go with your recommendations. Go ahead and build it.

## The answer (0.2 min)

ORD-3 was already built and reviewed before your approval, so there was nothing left to build. I checked the app again just now: the screen, its menu item and the managers-only access are all in place, with no errors.

Your approval is now recorded in the plan. It covers the managers' read-only access and the level 4 review.

I left the time zone limit as it is, since no account can run into it today. The two checks to make before you deploy are in the plan.

Nothing is committed yet. **Next is QA**, which you said comes separately: start it in a new session with "QA ORD-3". It will pick up from `work/plans/ORD-3.md`.
