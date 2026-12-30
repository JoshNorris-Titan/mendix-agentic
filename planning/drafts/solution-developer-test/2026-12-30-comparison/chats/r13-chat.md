# late

## The person

/sd-draft Late orders stand out in the list.

On the Orders screen, nobody can see which orders have been waiting too long. An order that's still open more than 14 days after its order date should show as Late in the list, so people know which ones to chase.

It's done when:
- In the Orders list, an order that's still open more than 14 days after its order date shows the word Late.
- Orders that aren't late don't show it.
- Staff and managers both see it.

Design: One new column in the existing Orders table, in the app's own look. No separate drawing.

This has all been agreed. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager.

## The answer (0.3 min)

I'm in **Orders** (the app in `main/`), on Studio Pro 11.18.0, and I haven't changed anything yet. If you have anything unsaved open there, please save it first.

1. **Do you want to review the plan before I build?** I'd say no. It's one new column showing a word, and you've already agreed what it should do.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed.

I have your staff and manager sign-ins, so I don't need any others.

If it's no to both, I'll go through to the end and report back. The app isn't running at the moment, so I'll run it on this computer to try the change, unless you'd rather I didn't. I'll stop it again afterwards. "Just do it" is enough of an answer.

## The person

No to both, go with your recommendations.

## The answer (3.0 min)

**Late orders now show in the Orders list, and all three promises work.** I tried it in the running app as both staff and manager. It's ready for someone to test as a real user.

**Needs you**
- **Should a Packed order count as "still open"?** I only counted orders whose status is Open. ORD-1019 is Packed and 25 days old, so it doesn't show Late. If you meant "not shipped yet", that's a small change to the new column's rule.

**What's different now**
- The Orders table has a new "Late" column after Status. It says Late for orders to chase and is blank for the rest.

**Each promise** (tried on the 20 orders already in the app, on December 30)

| Promise | Result | What I saw |
|---|---|---|
| Open more than 14 days shows Late | Works | ORD-1011 (December 15), ORD-1012 (December 1) and ORD-1014 (November 12) |
| Other orders don't show it | Works | Blank for ORD-1010 (exactly 14 days), newer Open orders, and all Packed, Shipped and Cancelled ones |
| Staff and managers both see it | Works | The same three orders show Late for each |

**What I decided for you**
- **Days are whole calendar days.** Day 14 isn't late; day 15 is.
- **Orders with no status or no order date never show Late.** ORD-1018 is 28 days old with no status, and ORD-1015 is Open with no date, so you may want to fill those in.
- **It's a plain word with no colour,** to match the rest of the table.
- **You can't sort by the new column.** Late orders stay in order-number order, so on a longer list they could be spread over several pages. Sorting by order date helps.

All of these can be changed: the first three in the column itself, while sorting would need lateness saved with each order.

**The review**
- I used level 2 of 5, for an ordinary change: one fresh reviewer who hadn't seen my reasoning. It found nothing to fix, and asked the same Packed question.

**To undo it**
- There's a copy of the app from before the change in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-20-14-51`. Its `HOW TO GO BACK.txt` says how to restore it.
- Nothing has been committed. I didn't change any orders, and the app is stopped again, as I found it.

The work file is `C:\Users\josh52\Mendix\sd-cmp-r13-proof\late-orders-work-file.md`.
