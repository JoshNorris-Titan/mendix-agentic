# Levels 3 to 5

You need the live page's read-out and today's screen first (sections 2 and 3 of the skill).

## How the helper agents work

With several tabs, do this for each one at level 3 or above, and tell the helpers what the other tabs change.

1. **You make the starting files,** once, so nobody works the same things out again: `shared.js` (the made-up people or orders, and any
   function that draws a row), `shared.css`, `around.html` when designs are whole screens (the app's top bar and menu), and
   `today.html`. `page.md` says how they're used. Build today's screen from them and check it before anyone draws.
2. **One plans.** It proposes three directions that differ in how the thing works, not how it looks, spread from the smallest
   change that could work to a bolder rethink. It names the one idea behind each design, in a few words, with no two alike, and gives
   each its letter. **Before anyone draws,** read the ideas side by side: if two would feel the same to use, swap one or drop it now.
3. **Three draw,** one per direction, two or three designs each and eight at most in all. Give each one its ideas, and the others' as
   already taken. Each writes its designs as a JSON list in the form `page.md` gives for `designs`, to its own file in the work folder, using the starting files. Each builds its own designs once in a folder of its own, fixes what fails,
   and hands them over: no polishing, and no testers of their own, since `tries` does that.
4. **Build the page,** which takes the pictures (section 4 of the skill).
5. **One checks the whole set,** from the pictures and the JSON: markup Mendix wouldn't render, a design that breaks section 3 or can't
   do what was asked, any two that work the same way, typed words that get lost or go unanswered, and anything added that's on the list in `looks-ai-made.md`.

Gather everything found, then fix it in one round. If two still work the same way, drop the weaker one and say so. Then
recommend one, build again and look once more. Go round again only for something that stops a design working.

Give each helper only what it needs. All of them: what was asked, who uses the screen and their main job, what's already decided, and the
page's read-out. The drawers and the checker also get the starting files and the paths of `SKILL.md` (section 3 is how to
draw) and `widget-markup.md`. Only the drawers get `page.md`, and only the checker gets
`looks-ai-made.md`. Helpers only read the app. If one returns nothing, run it again once, then
say what's missing. Without helper agents, do the same steps yourself.

## Level 4: think it through

Same helpers and number as level 3, with more care:

- Before planning, look at how the app's other screens handle the same job.
- Rough out at least twelve ideas in a line each, and draw only the best six to eight.
- The checker works on the first drawings, before anything is polished, and tries to get the job done in each as someone new to it. At
  every step: would they know to do this, see where,
  understand the label, and see that it worked? Fix every no.
- Show the awkward moments too, reached by using the design: nothing there yet, a very long list, saving with a mistake.

## Level 5: rethink it

The creative level: everything in level 4, and you may go much further than the request: the whole screen, how several screens fit
together, and what gets moved, merged or removed.

- **Keep the app's general theme:** its colours, fonts and logo. The freedom is in the experience: what people see first, what they do
  next, and how much they have to do.
- **Screens you rethink together share one tab,** drawn as one flow.
- **Look outside before planning:** three or four real products, one from a different field. Take the reason something works,
  not its look, and never describe one from memory. Never put the app's or company's name in a search.
- **Start from the job, not the screen.** Ask what today's screen is a way of doing. Level 4's twelve ideas are twelve other ways to do
  that job, none of them another one restyled, and the best are drawn as whole screens.
- **All three directions are rethinks.** Give each drawer its own rule, such as "no list to scan", "done without leaving this screen" or
  "the app does the first step". Drop a rule that hurts the job.
- **If the set could pass for level 3, swap in new ideas.** Don't push an old one further: asking for "bolder" tends to make
  designs more alike.
- **One design stays close to today's screen,** and says so, to compare the bold ones against. Draw the others from the job and the app's
  widgets, not by editing today's markup.
- **Every design still has to** do what was asked and be possible to build in Mendix. If you're not sure it is, say so.
- **Beside each design, say** what changes beyond the request, and what people would lose or have to relearn.
- **Don't pick the safe one.** Recommend the design that takes the most work off the person. Take your pick and ask what they still have to
  notice, remember, check or do by hand: what needs attention when they arrive, a mistake it could catch, what they must pass on to
  someone afterwards. Build those into the pick before showing it, even if another design had them first.
- **Get a fresh critic too,** at the same time as the checker, so there's one list and one round of fixes. It's one more agent, given only
  what the screen must do and the pictures of every design and state, not just the good ones. It says what stops each design working,
  never that it's too bold. Check each point yourself, and don't let a fix make a design tamer.
- **Choose your pick before the round of fixes, then polish only that one.** In the others, fix only what stops them working, breaks
  section 3 or looks AI-made, and put the rest under "Watch out". If the person picks another, polish it then.
