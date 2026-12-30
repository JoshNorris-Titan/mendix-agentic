# Evidence for `avoid.md`

Researched 2026-12-29 by 12 agents. This keeps what the list rests on, so a refresh can see what moved.

## How sure is it

- **AI designs are alike: well supported.** 15 models and 2,400 designs varied less with the subject than people's did (0.581 against 0.902),
  [Design Creativity Bench, Oct 2026](https://arxiv.org/html/2610.11539). 73 Lovable sites came down to about 12 designs,
  [2026](https://arxiv.org/html/2609.38183).
- **Looking AI-made loses trust: likely, not proven.** People trust work less when *told* AI made it
  ([13 experiments, 2025](https://par.nsf.gov/servlets/purl/10597787)). In about 24 Hacker News discussions people said an AI look made them leave
  or trust it less, but those are mostly developers. No study found changed only the design and measured trust. No direct complaints from
  ordinary users were found. In [Nielsen Norman Group's test, Aug 2026](https://www.nngroup.com/articles/ai-generated-images/) (77 people), AI
  pictures didn't score lower overall, though the few who suspected AI tended to rate the site lower.
- **It's the pile-up.** See the count below: 78% of AI pages had three or more of twelve signs, against 20% of people's sites and none of the
  working apps. The twelve were picked after an earlier count of mostly the same pages, so the gap is flattering.
- **Business apps are the thinnest part.** The count covers public pages, and nobody has counted signed-in AI-built apps. Rows 1 to 4 rest on comments and guides.

Most articles were read through a summarising reader. Check wording at the source before quoting anything.

## Our count, 2026-12-29

69 AI-built pages from public showcases (39 from Lovable), 45 well-known sites made by people, 12 working apps (GitHub, GitLab, Jira and others). Full
numbers in `runs/2026-12-29/counts.json`. The AI pages are small projects and the sites mostly belong to large companies, so some of the gap is budget.

| Sign | AI | Sites | Apps |
|---|---|---|---|
| Lucide icons (shows the shared starter kit, not a fault) | 81% | 7% | 0% |
| Arrow on a button | 57% | 9% | 0% |
| Three or more icons in tinted squares | 43% | 7% | 0% |
| Sparkle or lightning icon | 35% | 2% | 8% |
| Inter | 43% | 11% | 8% |
| Three equal cards in a row | 51% | 24% | 0% |
| One word of the main heading coloured | 35% | 11% | 17% |
| 01, 02 labels | 32% | 9% | 0% |
| Blurred blob | 23% | 2% | 0% |
| Frosted glass | 67% | 47% | 8% |
| Content hidden until scrolled to | 48% | 29% | 0% |
| Dark page | 36% | 18% | 8% |
| Pill above the main heading | 20% | 4% | 0% |
| Coloured glow | 25% | 9% | 0% |
| Pulsing dot | 16% | 2% | 0% |
| Cream page | 17% | 4% | 0% |
| Small capitals label above a heading | 33% | 22% | 8% |
| Row of big numbers | 22% | 11% | 0% |
| Gradient text | 25% | 16% | 0% |
| **Not more common in AI pages:** purple gradient | 16% | 22% | 8% |
| purple main button | 6% | 13% | 17% |
| coloured stripe, left edge | 1% | 4% | 0% |
| ten or more cards | 46% | 60% | 8% |

## Row by row

Discussion counts are separate Hacker News threads, Jan to Dec 2026, coded by hand by one reader. HN = `https://news.ycombinator.com/item?id=`

1. **Explaining the obvious.** 7 discussions, all since August: HN 50784119, 50793231, 50786692, 50784341, 49291231. Also in the
   [LLM UI Smells](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb) list. Can't be counted by script.
2. **Cards.** About 26 discussions: HN 50785769, 47208432. All 8 avoid lists read have a card rule and 5 ban nesting. The *number* of cards is not
   higher in AI pages, so the rule is about nesting and misuse.
3. **Badges and dots.** 18 discussions, rising: HN 50786844, 50784054, 51071443, 48700150. Pulsing dot 16% against 2%.
4. **Number tiles.** [MUI, Jul 2026](https://recipes.mui.com/blog/ai-generated-admin-dashboard-ui), [SaaSUI, Jun 2026](https://www.saasui.design/blog/saas-ui-looks-ai-generated),
   HN 49409215. 22% against 11%, and none of the working apps.
5. **Small labels.** 16 discussions, 6 of 8 lists: HN 50786844. The count is weak on its own (33% against 22%).
6. **Icon squares.** Strong count: 46% against 18%, and three or more on 43% against 7%. 21.7% of Krebs's pages had icon cards.
7. **Coloured stripe.** 9 discussions: HN 48748541, 48288278, plus [Willison, Dec 2026](https://simonwillison.net/2026/Dec/7/llm-ui-smells/) and
   [Canatselis, Jul 2026](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c). **Our count doesn't back it** (1% against 4%),
   but the script misses stripes drawn as separate shapes. One person defends it for showing state: HN 49867558.
8. **Colours.** Purple is the most named sign of the year (40 discussions: HN 48749396) but no longer more common in AI pages. Cream is rising (22 discussions:
   HN 49118554, 51112277, 50791398; 17% against 4%). [Anthropic's Opus 4.8 guide](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-4-8)
   calls cream and serif the model's house style. A designer says it predates AI: HN 49119123.
9. **Glow and gradients.** About 15 discussions on dark with glow; 6 of 8 lists; count above.
10. **Sparkles and emoji.** Sparkles 35% against 2%. Emoji alone is weak (14% against 9%) and is named less since September.
11. **Not real.** Dead buttons: HN 48444580, 49716688. Invented proof: [2026 study](https://arxiv.org/abs/2606.02184).
12. **Phrasing.** [Pew, Aug 2026](https://www.pewresearch.org/?p=356386): long dashes went from 5.79 to 11.19 per 10,000 words, and "not just X, it's Y" from 0.87 to 2.36.
    In our pages, 4.6 against 1.5 long dashes per 1,000 words.

**Web rows:** the count above; [Orbital Supply, Nov 2026](https://orbital.supply/blog/why-ai-websites-look-the-same) (all 24 one-line Claude pages had three or more equal blocks).

**Outside count:** [Adrian Krebs, Apr 2026](https://adriankrebs.ch/blog/design-slop/), 1,590 Show HN pages: 22% had four or more of 16 signs, 32% two or three. 5 to 10%
false alarms by his estimate, and no comparison with people's pages.

## Watching

Not ready to add or drop, so look at these first next time:
- **Cream and serif:** rising, small numbers. **Purple:** still the most complained about, but no longer more common in AI pages.
- **Coloured stripe:** people name it, the count doesn't show it.
- **Bare "newspaper" styling:** square corners and hairlines, already on some lists as the next default.

## Why the list is written this way

Vague advice such as "avoid a generic AI look" mostly swaps one default for another, says
[Anthropic's Opus 5.5 guide](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5#frontend-design-defaults). So each row names
the exact pattern, what to do instead and when it's fine.

## Not checked

Reddit (blocked), LinkedIn, X, YouTube, app store reviews, phone layouts, signed-in AI-built apps, and pages written directly by Claude or another coding agent.
That last gap matters most here.

## Changes

- **2026-12-29:** first version.
