# Planning the change

## Read first

1. **What was agreed.** A description, ticket, design or plain request. Keep its "what done means" items word for word as your promises. If there
   are none, write one to six that anyone could check by using the app. If a design was approved, build that design.
2. **What's there now.** Every screen, data and logic the change touches, live in Studio Pro. For a bug, find the cause: name one, say what you saw
   that points to it and what would prove you wrong, then check that before planning a fix.
3. **What relies on it.** Everything that opens, calls, shows or changes the same thing. This is where changes usually break an app.

## Find what the request didn't say

Missing these causes more failures than bad plans do. Go through all of them, and answer from the app first:

- **Who** can see it and use it, and who mustn't?
- **What about what's already there?** Records made before this change, with the new field empty.
- **Where else** is the same thing shown, changed, exported or calculated?
- **What if** there's nothing to show, a great many, a missing value, or two people at once?
- **What if it fails halfway?** What's saved, and what does the person see?
- **What works today** that someone would lose?

What the app can't answer, decide yourself: take the choice that's safest and easiest to change, and list it as assumed. If they're reviewing the plan, ask them instead: three
questions at most, each with your recommendation.

## The work file

One Markdown file, in the folder you were started in. If that's the Mendix app's own folder or inside it, use Documents. It's the plan, then the
record of the build, and what you pick up from if the session is cut off, so update it as you go. Leave out the parts a small change doesn't need.

```
# <The change>
Started <date> · Level <…> · Way back: <path> · Now: <planning, building, proving, reviewing, done>

## Asked for
<the request, word for word, or where it is>

## Promises
| # | What must be true | How I'll try it (who, where, what they do) | Result, and what I saw |

## Changes
| # | What in the app | New, changed or removed | Exactly what, one detail per line | How it was before | Library page | Read back | No errors |

## Relying on
| Mendix fact this depends on | Tested, or unproven? |

## Decided and assumed
| What | Why | How to change it |

## Left out
```

- **One detail per line:** each field's type and length, who may use it, each button's action. Details buried in a sentence get missed.
- Order the changes so each only needs what's above it: data, who may see it, logic, screens, then menus.
- **An unproven fact** gets a small try before anything depends on it, or a different approach that doesn't need it.
- Prefer what the app already does. Name the existing screen or logic you're following.

## Have risky plans checked

When it touches access, money, existing data, another system or shared logic, start one fresh agent before building or showing the plan. Give it the request, the work
file and how to read the app, nothing else:

> Read this plan and the app. Don't change anything. Try to prove the plan wrong. What did it forget? Look at people who'd gain or lose access, existing
> records, everything else that uses what's changing, failing halfway, promises that could pass while the real problem remains, and Mendix facts it takes for granted.
> For each problem say what you read in the app that shows it. Report only what would change the plan.

Change the plan for what's real. Note what you turned down, and why.

## If they're reviewing it

Show it in the chat in plain words, half a page at most: what will be different, what you decided for them, anything that gives or takes away access or deletes something, what's not
included, and how you'll prove it. Then the questions. Give the work file's path for the detail. Silence or a question isn't a yes. After a
yes, don't ask again unless what they'd get changes.
