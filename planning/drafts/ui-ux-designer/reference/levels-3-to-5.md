# Levels 3 to 5

You need the live page's read-out, the compiled theme and `widget-markup.md` first (section 3 of the skill).

## How the helper agents work

With several tabs, do this for each one at level 3 or above, and tell the helpers what the other tabs change.

1. **One plans.** It proposes three directions that differ in how the thing works, not how it looks, spread from the smallest
   change that could work to a bolder rethink.
2. **Three draw,** one per direction, two designs each. Tell each one what the others are doing, so it stays different.
3. **Three check,** one per set: markup Mendix wouldn't render, a design that can't do what was asked, and the points below.

Give each one only what it needs: what was asked, what's already decided, the page's read-out, the theme's path, and the paths
of `widget-markup.md` and `page.md`. They only read the app. Each drawer writes its designs as a JSON list in the form `page.md`
gives for `designs`, to its own file in the work folder. Fix or drop what the checks find, then put the rest on the page and
recommend one. If a helper returns nothing, run it again once, then say what's missing. Without helper agents, do the same
steps yourself.

**Every design:** text easy to read against its background, a label on every field, colour never the only signal, everything
usable by keyboard. It follows any screen or styling rules the project has written down.

## Level 4: think it through

Same helpers and number as level 3, with more care:

- Before planning, look at how the app's other screens handle the same job.
- Rough out at least twelve ideas in a line each, and draw only the best six to eight.
- Each drawer goes through its designs one step at a time as the person using them, and fixes whatever slows them down.
- Show the awkward moments too: nothing there yet, a very long list, a mistake.

## Level 5: rethink it

The creative level. You may go much further than the request: the whole screen, how several screens fit together, and what gets
moved, merged or removed.

- **Keep the app's general theme:** its colours, fonts and logo. The freedom is in the experience: what people see first, what they do
  next, and how much they have to do.
- **Screens you rethink together share one tab,** drawn as one flow.
- **Start from what the person is trying to get done,** not from how the app does it today.
- **Look outside before planning,** at how well-made products in and outside this field solve it. Never put the app's or company's
  name in a search.
- **Make the designs bold and very different from each other,** and show whole screens. A set that could pass for level 3 isn't
  done.
- **One design stays close to today's screen,** and says so, to compare the bold ones against.
- **Every design still has to** do what was asked and be possible to build in Mendix. If you're not sure it is, say so.
- **Beside each design, say** what changes beyond the request, and what people would lose or have to relearn.
- **Finish with a fresh critic:** one more agent, told only what the screen must do. It checks that each design works, not whether
  it's too bold. Fix what it finds without making the design tamer.
