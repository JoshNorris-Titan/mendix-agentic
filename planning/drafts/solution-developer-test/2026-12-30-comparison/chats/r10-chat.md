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

I'm in your Orders app, the copy in `sd-cmp-r10-proof\main`, on Studio Pro 11.18.0. Its title still says "Mendix", but its modules and Orders screen match. If you have anything unsaved open there, please save it first.

1. **Do you want to review the plan before I build?** I'd say no, because this is one new column, and it doesn't change who can see what or touch your existing orders.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed.

I have the staff and manager test sign-ins, so I don't need anything else.

No to both and I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't.

## The person

No to both, go with your recommendations.

## The answer (4.0 min)

**Yes, it's done.** Late orders now show the word Late in the Orders list, and I checked it on screen as both staff and a manager.

## Needs you
There's nothing you have to do, and Studio Pro has already saved the change. One choice is worth confirming:

- **Should Packed orders count as "still open"?** I counted only orders whose status is Open. That leaves two old orders unmarked: ORD-1019 (Packed, dated 12/5) and ORD-1018 (no status, dated 12/2). If people should chase those too, tell me and I'll include them.

## What's different now
The Orders table has a new Late column between Status and the Open button. Late orders show a Late label there, and it's blank for the rest.

## What I checked

| Promise | Result | What I saw |
|---|---|---|
| Orders open more than 14 days show Late | Works | ORD-1011 (15 days), ORD-1012 and ORD-1014 show it |
| Orders that aren't late don't | Works | The other 17 are blank, including ORD-1010 at exactly 14 days |
| Staff and managers both see it | Works | Both see the same three orders marked |

I didn't see the label's colour, because my browser tool only reads text. It's set to the app's standard red.

## What I decided for you
I can change any of these if you'd like something different:
- **Whole days count:** an order becomes Late on day 15, whatever the time of day.
- **No order date means no label:** there's nothing to count from. This affects ORD-1015.
- **It's always current:** Late is worked out each time the list opens, so it already covers existing orders.

## The review
I chose level 2 of 5, for an ordinary change. A fresh reviewer found nothing to fix. They raised the same question about Packed orders and orders with no status.

A command to check for earlier uncommitted changes was refused, so I didn't check that before building.

## To undo it
There's a copy of the app from before the change in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-21-00-40`. `HOW TO GO BACK.txt` in that folder explains how to restore it. Nothing has been committed, I didn't change any orders, and the app is stopped again, as I found it.

The full record is in `C:\Users\josh52\Mendix\sd-cmp-r10-proof\late-orders-work.md`. The change is ready for someone to test as a real user; that hasn't been done yet.
