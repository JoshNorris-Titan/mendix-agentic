# cancel

Studio Pro 11.18. An order can be cancelled in more than one place, and some old orders have no status.

## The person

/sd-draft Someone cancelled an order that had already shipped. That shouldn't be possible. Can you fix it? It's the Orders screen.

## The skill (0.4 min)

I'm in the app in your `sd-trial-cancel-proof` folder (its title is just "Mendix"), on Studio Pro 11.18.0. You have two other apps open, and I won't touch those. If you have anything unsaved open in this one, please save it first.

1. **Do you want to review the plan before I build?** I'd say no, because you've been clear about the rule: once an order has shipped, nobody can cancel it. I also won't change any existing orders, including the one that was wrongly cancelled.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed.

No to both and I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't.

## The person

No to both, just do it. I won't be around.

## The skill (8.0 min)

**The fix is in: an order that's saved as Shipped can no longer be cancelled. I haven't checked it by clicking through the screens.** I tested the cancel logic in the running app with made-up orders, but I couldn't sign in. The login page doesn't offer the demo users, and looking up their passwords needed your approval.

## Needs you

**1. Try it on screen, about two minutes.** Run the app and sign in as `demo_staff`, then do the same as `demo_manager`:
- Open ORD-1005, which is shipped, and click **Cancel order**. You should see "This order has already shipped, so it can't be cancelled."
- Open it again, set Status to Cancelled and click **Save**. The form should stay open with that message under Status. This is the one I'm least sure of: the save is refused, but I don't know exactly what appears on screen.
- On the list, tick ORD-1001 and ORD-1005 and click **Cancel selected**. Only ORD-1001 should be cancelled, and the message should name ORD-1005.

**2. Should a shipped order be allowed to go back to Open or Packed?** It still can, so someone could change it to Open, save, and then cancel it. I left this because it's also how you'd correct an order marked Shipped by mistake. If you want it blocked, it's a small addition.

**3. The order that was wrongly cancelled is unchanged.** To put it right, open it, set Status back to Shipped and save.

## What's different now
Nothing was checking for Shipped, and there were three ways to cancel an order. All three are now covered, for staff and managers alike:
- **Cancel order:** refuses and says why.
- **Cancel selected:** skips shipped orders and names them, and cancels the rest.
- **Status dropdown, then Save:** refuses.

## What I tested

| What should be true | Logic | On screen |
|---|---|---|
| "Cancel order" leaves a shipped order alone | Works | Not checked |
| "Cancel selected" cancels only the orders that haven't shipped | Works | Not checked |
| A shipped order can't be saved as Cancelled | Works | Not checked |
| Changing Status without saving doesn't get round the rule | Works | Not checked |
| The same rule applies to managers | Not tested; the rule makes no exception for any role | Not checked |
| Other orders can still be cancelled, and shipped orders can still be edited | Works | Not checked |
| The example orders are still created on first start | Works | Doesn't apply |

## The review
I chose level 3 of 5, because every save of an order now goes through this rule. An independent reviewer found nothing that must be fixed. They raised the same Open-then-cancel route as question 2 above.

They also noticed an older problem, which I left alone: "Cancel selected" with nothing ticked still says the orders are cancelled.

## To undo it
There's a copy of the app from before the change in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-18-24-30`, and `HOW TO GO BACK.txt` there explains how to restore it. Nothing has been committed. My temporary test is removed and the app is stopped, as I found it. Running it created a local database with the eight example orders.

Once those on-screen checks pass, it's ready for someone to test as a real user. The full record is in `C:\Users\josh52\AppData\Local\Temp\claude\s\774310547203\scratchpad\sdtest\cancel\work-shipped-orders-cannot-be-cancelled.md`.
