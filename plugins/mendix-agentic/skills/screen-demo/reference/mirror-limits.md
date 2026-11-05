# What the design mirror can't show

The mirror draws the app's pages from the model, with made-up data and the app's logic only where
it was rebuilt. A demo recorded there must not claim more. When one of these bears on the path being
recorded, a caption says so in plain words and says what the real app does; the report lists each
under NOT SHOWN. Merged from Titan Time's and WebCoQuote's lists (SPB-128); the mirror's own
`DIVERGENCES.md` has the full list with ids, so name the ids that apply.

| The mirror | Caption it like |
|---|---|
| sends no email | "In the real app this sends an email to …; the design copy doesn't send mail." |
| shows some popups as a whole page | "In the real app this opens as a popup over the list." |
| runs each list's data once, so counts and totals don't recount after a change | "In the real app the count updates to …" (never caption a recount the video doesn't show) |
| has no access rules on data, so a list can show rows the app would hide | "In the real app this person only sees their own …" |
| doesn't run the app's Java or JavaScript actions, scheduled events or background work | "In the real app this runs overnight / in the background and …" |
| has no real file upload or download | "In the real app you'd pick a file here." |
| has no single sign-on and no real sign-in page; who is signed in comes from the address | nothing to caption unless the change is about signing in; then it is recorded on the app or dev |
| shows a marker where something isn't rebuilt yet | don't record across a marker; the caption would not be true |

What the mirror *does* show truthfully: the layout, the styling, the captions and labels, which
buttons and fields each role sees, and the path through the pages.
