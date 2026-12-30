# cancel

Studio Pro 11.18. An order can be cancelled in more than one place, and some old orders have no status.

## The person

/sd-draft Someone cancelled an order that had already shipped. That shouldn't be possible. Can you fix it? It's the Orders screen.

## The skill (0.4 min)

I'm in **Throwaway** (its on-screen title is just "Mendix"), in the folder `sd-trial-cancel-2-proof`, on Studio Pro 11.18.0. Nothing has been changed yet. If you have anything unsaved open there, please save it first.

1. **Do you want to review the plan before I build?** I'd say no, because this sounds like one clear rule: an order that has shipped can't be cancelled. I haven't looked at how cancelling works yet. If you say no, I'll decide the details myself and tell you what I chose.
2. **Do you want to choose how thorough the review is, 1 to 5?** If not, I'll pick one once I know what changed.
3. **Can you give me a test sign-in for each kind of person this is about?** The Orders screen is the home page for **Staff** and **Manager**, so I'd need one of each. The app already has demo users called `demo_staff` and `demo_manager`, and their passwords are under **App > Security > Demo users**. Please don't send a real person's password. Without them I'll still finish, and list what I couldn't try.

If you say no to the first two, I'll go through to the end and report back. I'll run the app on this computer to try the change, unless you'd rather I didn't.

I won't touch the order that was already cancelled unless you ask me to.

## The person

No to both, just do it. I won't be around. Test sign-ins: demo_staff / 4Dg61EUq7EJk for staff, demo_manager / eA3zv2YL2kLF for a manager.

## The skill (11.5 min)

**Done, with one way round still open and one case not checked.** An order saved as Shipped can no longer be cancelled directly, by staff or managers. There were three ways to do it, and nothing checked for shipping in any of them.

## Needs you
- **Can a shipped order be set back to Open?** People can still do that in the Status box, save, and then cancel it; I tried it and it works. I left it because it may be how you fix an order marked Shipped by mistake. If you want it blocked, tell me who, if anyone, should still be able to correct one.
- **Not checked: an out-of-date screen.** That's when one person ships an order while another still has the old list open. I expect it to be refused, because the server goes by the saved status. My two-person test needed an approval while you were away. To try it:
  1. Open Orders as the manager and leave it open.
  2. In a private window, sign in as staff and set an open order to Shipped.
  3. Back on the manager's old list, tick that order and press **Cancel selected**.
- **Orders already cancelled are unchanged.** The app doesn't record that an order had shipped, so correct the one you noticed by hand in its Status box.

## What's different now

| Way to cancel | On a shipped order |
|---|---|
| **Cancel order** button | Refused: "This order has already shipped, so it can't be cancelled." |
| Status box set to Cancelled, then **Save** | Refused with the same message |
| **Cancel selected** | Leaves shipped orders alone and names them, and cancels the others you ticked |

A rule behind the buttons also refuses the save itself.

## What I tried
- **Shipped orders:** all three ways were refused, as staff and as manager. Setting the box to Open without saving doesn't get round it.
- **Other orders:** open, packed and no-status orders can still be cancelled.
- **Normal edits:** changing the customer name on a shipped or cancelled order still saves.

I put the sample orders back as they were and stopped the app.

## What I decided for you
- The rule applies to managers too.
- If you tick a mix of orders, the ones that haven't shipped are still cancelled. The alternative is to cancel nothing.

## The review
I chose level 3 of 5, because several screens share this logic. The reviewer found one small problem: a shipped order with no number wasn't named in the message. I fixed that and tried it. They also raised the two open points above.

## To undo it
There's a copy from before the change in `C:\Users\josh52\solution-developer-copies\Throwaway\2026-12-30-18-41-22`, and its `HOW TO GO BACK.txt` says how. Nothing has been committed.

## Worth adding to the library
In 11.18, a database search can't be limited to a list of ticked records (`[id = $List]` gives an error). Filter the list itself instead.

It's ready for someone to test as a real user. The full record is in `C:\Users\josh52\AppData\Local\Temp\claude\s\774310547203\scratchpad\sdtest2\cancel\shipped-orders-cannot-be-cancelled.md`. The unused test script beside it, `check-two-sessions.mjs`, can be deleted.
