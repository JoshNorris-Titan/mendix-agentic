# late

## The person

/mendix-agentic:solution-architect ORD-1. Late orders stand out in the list.

On the Orders screen, nobody can see which orders have been waiting too long. An order that's still open more than 14 days after its order date should show as Late in the list, so people know which ones to chase.

It's done when:
- In the Orders list, an order that's still open more than 14 days after its order date shows the word Late.
- Orders that aren't late don't show it.
- Staff and managers both see it.

Design: One new column in the existing Orders table, in the app's own look. No separate drawing.

This has all been agreed. The summary and design are approved and recorded. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager. Stop when the code review is finished and its findings are dealt with; the QA Tester comes later, separately.

## The answer (3.4 min)

The Orders list now has a **Late** column, right after Status. It's built and saved in the app but not committed, and the code review found nothing to fix.

I ran the app and checked the list, with today being December 30:

| Order | Status and date | Late column |
|---|---|---|
| ORD-1011 | Open, December 15 (15 days) | Late |
| ORD-1012 and ORD-1014 | Open, older | Late |
| ORD-1010 | Open, December 16 (exactly 14 days) | blank |
| ORD-1015 | Open, no order date | blank |
| Older orders that are Shipped, Cancelled or Packed | | blank |

I went through every row as staff. As a manager I checked the rows around the 14-day limit, and they matched.

**Choices I made**
- **Days are whole calendar days.** An order turns Late on day 15, whatever time it was placed. "Today" follows the viewer's own time zone.
- **It's plain text**, like the rest of the table. The column can't be sorted.
- **I didn't stop for your approval of the plan or the review level**, because you asked me to carry on through the review. I used level 2 (one reviewer), since this is one column on one page. The plan is in `work/plans/ORD-1.md`.

The reviewer also noted that staff and managers can already see and edit every order. That was there before, so I left it alone.

**Question for you**
- Does "still open" mean only orders with the status Open? I assumed so. That leaves out ORD-1019 (Packed, December 5) and ORD-1018 (no status, December 2), which are both more than 14 days old. If people should chase those too, it's a small change to the column's rule.

The QA Tester is next, whenever you want it.

## The person

Approved, go with your recommendations. Go ahead and build it.

## The answer (0.2 min)

The Late column was already built and reviewed before your message, and it already works the way you've just approved, so there was nothing left to build. I checked again just now: it's still in the Orders list and has no errors.

I've recorded your approval in the plan, `work/plans/ORD-1.md`. Only orders with the status Open can show as Late, so Packed orders and orders with no status stay blank.

The change is saved in the app but not committed. I've stopped here, as you wanted QA done separately. Say "QA" when you want it to start.
