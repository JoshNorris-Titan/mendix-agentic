# customers

## The person

/mendix-agentic:solution-architect ORD-2. Customers are picked from a list.

Today people type the customer's name on every order, so the same customer ends up written in different ways. Customers should have their own list, and an order should pick its customer from it.

It's done when:
- On an order, new or existing, staff and managers pick the customer from a list instead of typing the name.
- Every existing order keeps its customer.
- The same customer appears only once in the list.
- Managers have a Customers screen, in the menu, where they can add a customer and rename one. Staff can't do either.
- The Orders list still shows each order's customer.

Design: A drop-down on the existing order form in place of the name box, and a simple Customers screen built like the Orders one. The app's own look. No separate drawing.

This has all been agreed. The summary and design are approved and recorded. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager. Stop when the code review is finished and its findings are dealt with; the QA Tester comes later, separately.

## The answer (4.7 min)

The ORD-2 plan is ready for your approval, and nothing in the app has been changed yet. The summary and design were already approved, but the plan wasn't. It includes access changes, so it still needs your yes.

**Plan:** `C:\Users\josh52\Mendix\sd-cmp-r01-proof\work\plans\ORD-2.md`

- **Approach:** Orders get a customer drop-down, and managers get a Customers screen. The first time the app starts, it links existing orders to customers. Names that differ only in capitals or spaces become one customer, so the 20 orders give 11 customers. ORD-1014 has no customer today and stays blank.
- **Review level:** 4 out of 5, because it changes access rights and converts existing orders. A separate critique of the plan caught a wrong customer count and some missing checks, which are now fixed.
- **Access changes you'd be approving:**
  - Staff can read all customer names, which the drop-down needs.
  - Managers can read, add and rename customers.
  - Both can set the customer on an order.
  - Nobody can delete a customer.
  - Both lose access to the old typed name, which stays stored as a backup.

**Creating new orders:** the app has no button to create an order. The new drop-down would work on a new order, but nobody can start one from a screen, so I can't show the "new" part of your first point working. I've left a "New order" button out of the plan because it wasn't in what was agreed.

# Questions

1. Do you approve this plan, including the access changes? If yes, I'll build it and carry on until the code review's findings are dealt with. The only stop on the way is to confirm the review level with you once it's built.
2. Should I add a "New order" button to the Orders list? If you don't say, I'll leave it out.

## The person

Approved, go with your recommendations. Go ahead and build it.

## The answer (13.6 min)

## What these changes do

Staff and managers now pick an order's customer from a list instead of typing the name. Existing orders keep their customers, and different spellings of the same name have become one customer. Managers have a Customers screen where they can add and rename customers; staff can't open it. The Orders list still shows each order's customer.

## Where it stands

**ORD-2 is built, and the code review found nothing that blocks it.** I fixed the two real problems, and the whole app has no errors. It's saved in the app but not committed, and I've stopped before QA.

I tried it as both staff and manager:
- **Existing orders:** all 19 orders with a customer name are linked, to 11 customers. ORD-1014 had no name and is still blank.
- **Restarting:** linking doesn't run again, and an order whose customer was cleared stays blank.
- **New orders:** I couldn't test these, because the app has no button to make one.

## Review findings

I took "go with your recommendations" as your yes to review level 4, so two reviewers checked it independently.

| Finding | Verdict |
|---|---|
| The startup flow's drawing had shapes stacked on top of each other (both reviewers) | **Fixed.** Layout only; the app restarted cleanly. |
| A name pasted with "hard" spaces (common from Word or web pages) could get in as a look-alike duplicate | **Fixed and tried again as manager.** The duplicate and a blank made of hard spaces are both refused. |
| The database copy I took before the change contains password hashes | **Real, so don't commit it.** I kept it as your way back. |
| No limit on which customers each role can see, and managers can create them | **As approved** in the plan. |
| Fields added to orders later will be open to staff and managers by default | **Not changed;** it was like this before. |
| Sample orders would have no customer if customers exist but orders don't | **Left;** sample data only. |
| Linking loads all orders at once | **Left;** fine at this size, but check first if there are tens of thousands. |
| If two managers save the same new name at the same moment, one is refused, but it's unclear how the message would appear | **Left, not tried.** |
| A test customer was left in the list | **Real;** see below. |

## Decisions I made while building

- **Shared name tidying:** one small flow does it for saving and linking, so both follow the same rule. The alternative was repeating the rule in each place. To undo it, put the rule back into `BCO_Customer`, `ACT_Customer_Save` and `SUB_Order_LinkCustomers`.
- **Database copy:** it's in `work/ORD-2-before.default.script`, not the separate folder the plan named, because this computer refused copying outside the workspace. You can move or delete it freely.
- **Other differences from the plan:** only the hard-space fix. There are none from the design.

## Left for you

- **Test customer:** "Test customer" is still in your local list, because the app has no way to delete one.
- **Before release:** back up each environment's database before its first start on this version, because that start links the orders. Then check the log line "Customer list made from the existing orders": linked plus skipped should equal the number of orders. If linking fails, the app is designed not to start.
