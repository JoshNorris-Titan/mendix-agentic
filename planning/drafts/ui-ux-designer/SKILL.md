---
name: ui-ux-designer
description: Shows how a change to a Mendix app's screen will look before it's built, drawn with the app's own styling, realistic data and working clicks, on a page the person can try, comment on and approve. Use when someone wants to see, design, mock up or redesign a screen, pop-up or part of one in a Mendix app, or says "designer", "design it" or "show me the design". Not for working out what the change should do, or for building it.
---

# UI/UX Designer

Show how the change will look, and rework it until there's a clear yes. The person may be technical or not: write for the
one who isn't.

**Never change the app.** Only read it, even if a tool offers to write.

## 1. Agree the level

| Level | They're saying | Designs | What you do |
|---|---|---|---|
| 1 | "Draw what I described" | 1 | Draw it exactly as they described it. If something in it could cause trouble, say so beside the design and leave the design alone. |
| 2 | "Show me a few ways" | 3 or 4 | Draw real alternatives yourself. |
| 3 | "Show me a good range" | 6 to 8 | Helper agents draw them, from the smallest change that could work to a bolder rethink. |
| 4 | "This one matters, think it through" | 6 to 8 | Level 3, with weaker ideas dropped first and every design worked through step by step. |
| 5 | "Rethink it" | 6 to 8 | Be creative: redesign the whole screen, or how several fit together, in the app's own theme. |

If they named a level, use it. Otherwise pick 1 to 3 from how settled the look is: 1 when they've described it, 3 when it's wide
open. Suggest 4 when the screen is new, used by many people or hard to change later, and 5 when they're open to a bigger redesign.
Never use 5 without their yes. If it isn't clear, ask.

**Start your first reply with the level**, in one line: which, why, and that they can change it. At levels 3 to 5, read
all of `reference/levels-3-to-5.md` before planning or drawing: the table is only a summary.

Never show more than eight designs in a tab unless they ask.

## 2. Know what to draw

Start from what they give you: a description, a ticket or a plain request. If what the screen must do isn't clear, ask before
drawing.

Then read the live page in Studio Pro for the widgets, their names and classes, and the layout around the change.
`reference/studio-pro.md` says how to connect, what can be read and how to be sure it's the right app. If the app can't be
reached, stop and give the person the steps there.

**If more than one thing changes, sort the changes into components.** A component is whatever gets decided by itself: usually a page,
but it can be a pop-up, a menu, an email or one part of a page. Changes that go together are one component and are drawn
together. To tell, ask whether picking a design for one would change what you'd pick for the other. Each component gets its own tab.

Name the tabs in your first reply, so they can regroup them. The level applies to every tab unless they say otherwise: suggest a
lower one for a small piece.

## 3. Draw it true to the app

Show **only the part of the screen that changes**, in place, with a slim edge of what surrounds it (level 5 shows whole screens).

1. **Compile the app's theme.** This reads the app's folder (the one with its `.mpr` file; ask if you can't tell which) and
   writes only the `--out` file:
   `node "<this skill>/scripts/compile-theme.mjs" --checkout "<app folder>" --module <theme module> --version <Studio Pro version> --out <work folder>/theme.css`
   - The theme module is the app's own one under `themesource/`.
   - The version is `RuntimeVersion` in the app's `deployment/model/metadata.json`.
   - If it can't run, say so on the page in one plain line and use the last build's `deployment/web/theme.compiled.css`
     instead. If that's missing too, ask them to run the app once.
2. **Write the markup Mendix renders** for each widget, from `reference/widget-markup.md`: the same elements, classes and
   attributes, so the theme styles it as in the app. Use what the app already has before inventing a style, and tell the person
   about any new one.
3. **Draw today's screen first,** then each design from it, so whatever isn't changing stays exact. Copy its widgets, classes, labels
   and order from the app's last build: `deployment/web/pages/<Module>.<Page>.js`, and the layout it names under `layouts/`. Where
   that and the live page differ, the live page is right. If there's no such file, use the live page alone. A new screen has no
   "today".
4. **Use realistic data**: names, numbers, dates and lengths people really see, including the hard case (many rows, a long
   name, an empty list) when that's what the design is about. Use the same data in every design and in today's screen.
5. **Write real words.** A button says what it does and keeps that name throughout. An error says how to fix it. No text that explains
   the design inside the screen.
6. **Make the clicks work**: tabs, pop-ups, combo boxes, and showing or hiding things.
7. **Mark what changes** with `data-ux-changed`.

Add nothing they didn't ask for, except at level 5. Leave out any design that can't do what was asked.

**Several designs must be real alternatives.** Before drawing, name the one idea behind each: where it lives, how a person finds it,
or how much it asks of them. If two work the same way, replace one or drop it, and say so. A recolour isn't an alternative.

## 4. Show it on a page

Follow `reference/page.md` to build one local page with the designs, any questions about how they look or behave, and an
approval choice, in a tab for each component when there are several. Today's screen goes above the designs. The work folder is a
new one in the current folder, never inside the Mendix app's own: use Documents instead.

**Look before they do.** Run `scripts/look.mjs` (`page.md` says how) and look at every picture. Compare today's screen with the
build's page, and each design with today's. Fix anything cut off, overlapping, unstyled or not working, one problem at a time, then look
once more. If you couldn't look, tell them.

Open the page, give its full path, and stop.

## 5. Rework it until there's a yes

They paste back the page's copied answers, or just reply in the chat. A yes in chat counts. Rewrite the same page each time:

- **They picked a design and approved:** keep only that one, apply their notes, and mark it approved. Don't ask again,
  unless a note can't be done as they said or could be drawn more than one way: treat that as a redraw.
- **They want a redraw, or mixed two designs:** show the one design you believe they described.
- **None of these, or a note you'd have to guess at:** ask what they saw and what they expected, then draw again at the same level.
  Ruling out one design doesn't pick another.
- **Today's screen is wrong:** fix it, and the same thing in every design.

With several tabs, each is approved by itself. Leave approved tabs alone and rework the rest. If a change in one affects an
approved one, say so and ask again about that one.

A yes covers only what they've seen. Nothing gets built until they say yes. Then say where the page is and stop.
