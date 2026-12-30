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

## The answer (4.3 min)

## What these changes do

The Orders list has a new Late column. An order whose status is Open shows a red "Late" badge there once it's more than 14 days past its order date. Every other order shows nothing. Staff and managers both see it, and nothing else on the screen has changed.

## Where it stands

ORD-1 is built and reviewed. The review found nothing to fix. The change is saved in the app but not committed, and I've stopped here, before QA.

I checked it in the running app, signed in as staff and as a manager; both see the same three late orders:

| Order | Result |
|---|---|
| Open, 15 Dec (15 days ago), and two older Open orders | Late |
| Open, 16 Dec (exactly 14 days ago) | Not late |
| Open, no order date | Not late |
| Old orders that are Shipped, Cancelled, Packed or have no status | Not late |

## One question for you

**Should a Packed order count as "still open"?** I took "still open" to mean the status called Open. That means ORD-1019, which is Packed and dated 5 December, doesn't show Late even though it's 25 days old. If people should chase packed orders that haven't shipped, it's a small change to the rule.

## Choices I made
- **Whole days:** lateness counts calendar days, because the list shows dates without times. An order turns Late at the start of day 15, by the clock of the person looking.
- **Red badge:** I used the app's existing red badge instead of plain text, so late orders stand out.
- **No plan stop:** you said it was all agreed and to stop after the review, so I didn't pause for you to approve the plan or pick a review level. I used level 3 of 5, one thorough reviewer, because the date cut-off was the likeliest thing to get wrong.

## For QA
- A freshly set-up copy of the app has no late orders in its sample data. This copy already has some.
- A list left open past midnight may not update until it's reloaded.

The plan is in `work/plans/ORD-1.md`, and the app is still running at http://localhost:8206/.

## The person

Approved, go with your recommendations. Go ahead and build it.

## The answer (0.2 min)

ORD-1 was already built and reviewed before your reply, so there was nothing left to build. I checked again just now: the Late column is still in place and the page has no errors.

**Packed orders:** I've taken your answer to mean the rule stays as built, so only orders with the status Open can show Late. ORD-1019, which is Packed and dated 5 December, won't show it. If you did want Packed orders included, tell me; it's a small change, followed by a quick re-check in the app.

I've recorded your approval and that decision in `work/plans/ORD-1.md`. Nothing is waiting on you.

The change is saved in the app but not committed. QA is next, and I haven't started it because you wanted it done separately. Say "QA" when you want it to run.
