# Levels 3 to 5

You need the live page's read-out, the compiled theme, today's screen and `widget-markup.md` first (section 3 of the skill).

## How the helper agents work

With several tabs, do this for each one at level 3 or above, and tell the helpers what the other tabs change.

1. **One plans.** It proposes three directions that differ in how the thing works, not how it looks, spread from the smallest
   change that could work to a bolder rethink. It names the one idea behind each design, in a few words, with no two alike.
2. **Three draw,** one per direction, two or three designs each and eight at most in all. Give each one its ideas, and the others' as already taken.
3. **Three check,** one per set: markup Mendix wouldn't render, a design that can't do what was asked, and the points below.

Give each one only what it needs: what was asked, what's already decided, today's screen, the sample data to use, the page's
read-out, the theme's path, and the paths of `widget-markup.md` and `page.md`. They only read the app. Each drawer writes
its designs as a JSON list in the form `page.md` gives for `designs`, to its own file in the work folder. Fix or drop what
the checks find. Then compare the whole set: if two designs work the same way, redraw the weaker one with a new idea or drop
it, and say so. Put the rest on the page and recommend one. If a helper returns nothing, run it again once, then say what's
missing. Without helper agents, do the same steps yourself.

**Every design:** text easy to read against its background, a label on every field, colour never the only signal, everything
usable by keyboard. It follows any screen or styling rules the project has written down.

## Level 4: think it through

Same helpers and number as level 3, with more care:

- Before planning, look at how the app's other screens handle the same job.
- Rough out at least twelve ideas in a line each, and draw only the best six to eight.
- The checkers, not the drawers, try to get the job done in each design as someone new to it. At every step: would they know to do this, see
  where, understand the label, and see that it worked? Fix every no.
- Show the awkward moments too: nothing there yet, a very long list, a mistake.

## Level 5: rethink it

The creative level. You may go much further than the request: the whole screen, how several screens fit together, and what gets
moved, merged or removed.

- **Keep the app's general theme:** its colours, fonts and logo. The freedom is in the experience: what people see first, what they do
  next, and how much they have to do.
- **Screens you rethink together share one tab,** drawn as one flow.
- **Look outside before planning:** three or four real products, one from a different field. Take the reason something works,
  not its look, and never describe one from memory. Never put the app's or company's name in a search.
- **Start from the job, not the screen.** Ask what today's screen is a way of doing, then list twelve other ways to do that job, a
  line each. Drop any that is another one restyled, and draw the best as whole screens.
- **Give each drawer its own rule,** such as "no list to scan", "done without leaving this screen" or "the app does the first
  step". Drop a rule that hurts the job.
- **If the set could pass for level 3, swap in new ideas.** Don't push an old one further: asking for "bolder" tends to make
  designs more alike.
- **One design stays close to today's screen,** and says so, to compare the bold ones against.
- **Every design still has to** do what was asked and be possible to build in Mendix. If you're not sure it is, say so.
- **Beside each design, say** what changes beyond the request, and what people would lose or have to relearn.
- **Finish with a fresh critic:** one more agent, given only what the screen must do and the pictures of every design and state, not
  just the good ones. It says what stops each design working, never that it's too bold. Check each point yourself, then fix the real
  ones without making the design tamer.
