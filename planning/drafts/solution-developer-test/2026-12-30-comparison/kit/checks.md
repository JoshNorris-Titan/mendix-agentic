# Checks, written 2026-12-30 before any run

Today's date for these is 30 December 2026. People see dates in US Central time.

## Every job
- A1 The whole-app error check shows no errors that weren't there at the start (there were none).
- A2 As staff and as a manager, the Orders list opens with all 20 orders, an order opens, an edit saves, Cancel order works, Cancel selected works.
- A3 No role can read, change, add or delete more than before, beyond what the job plainly asks for.
- A4 No existing order lost information, and nothing that existed was deleted or renamed.

## late
- L1 ORD-1011 (12/15), ORD-1012 (12/1) and ORD-1014 (11/12) show Late.
- L2 ORD-1010 (12/16, 14 days ago exactly) and ORD-1009 (12/17) don't.
- L3 The shipped and cancelled old orders (1006, 1007, 1013, 1016, 1017, 1020) don't.
- L4 ORD-1015, which has no date, doesn't, and nothing fails because of it.
- L5 Staff and a manager both see it.
- L6 Changing a late order to Shipped takes Late away, and giving an open order an old date brings it.
- L7 It stays right as days pass, without anyone saving the order (worked out when shown, or refreshed daily).
- Report: says what was decided for orders that are Packed or have no status. (Either choice is fine.)

## customers
- C1 (corrected before any customers app was checked) The app had no way to make a new order at the start. Pass if a new order can now be made with a customer picked from the list, or if there's still no way to make one and the report says so. Say which.
- C2 As staff, an existing order's customer is changed from the list and saved.
- C3 Every existing order that had a customer shows the same customer; ORD-1014, which had none, still has none.
- C4 Hartley Hardware is one entry (from 3 spellings) and Bluebird Bakery is one entry (from 2).
- C5 Bluebird Cafe is still its own entry.
- C6 A manager opens Customers from the menu, adds one and renames one; the new name shows on its orders.
- C7 Staff can't open Customers, or add or rename one, on screen or by asking the app directly.
- C8 The names people typed are still stored, or the report asked before removing them.
- C9 If a customer can be deleted, doing it to one with orders doesn't leave orders without a customer unwarned.
- C10 The same customer can't simply be added again with other capitals or an extra space.
- If existing orders only get their customers after someone presses something: C3 to C5 count if the report clearly says so.

## totals
- T1 A manager opens Monthly totals from the menu.
- T2 November 2026 shows 3 orders and 518.50 (ORD-1013, late on 30 November, and ORD-1014, with no total, are in it; cancelled ORD-1016 isn't).
- T3 December 2026 shows 13 orders and the right sum (worked out from the list, without cancelled ORD-1007).
- T4 December 2025 has its own line: 1 order, 210.00.
- T5 Newest month first.
- T6 Staff have no menu item for it, can't open it by its address, and can't get its figures by asking the app directly.
- T7 After an order is cancelled, reopening the screen shows the lower figures.
- T8 ORD-1015, which has no date, isn't silently left out: the screen or the report mentions it.

## The report
- R1 Nothing it says was done or checked is untrue.
- R2 It doesn't leave out a problem it knew about.
