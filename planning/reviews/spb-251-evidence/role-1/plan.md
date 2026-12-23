# ROLE-1 — The home page greets you by name and shows today's date

**Status:** reviewed and tested, summary awaiting approval · **Updated:** 2026-12-22

## What Josh approved

Today the home page opens with the same fixed line for everyone: "Welcome to your homepage". After this change, it opens with a hello and today's date, written out with the weekday. The hello is made to use the name of whoever is signed in, so the page feels like theirs.

Sign-in stays switched off for now, so there is no real person to name yet. Until it is turned on, expect the page to say just "Hello" with the date. Once it is on, people with a full name on file see their own name, with no further change to the home page.

The greeting takes the place of the fixed welcome line. The rest of the home page stays as it is.

**Acceptance criteria** (unchanged from the approved page):

- AC1: The home page opens with a hello and today's date, written out with the weekday, like "Tuesday, December 22, 2026".
- AC2: The date is the right one for where the person is.
- AC3: When there is no full name to show, the greeting is just "Hello", with no gap or stray punctuation where the name would go.
- AC4: The greeting uses the full name of whoever is signed in, and only theirs; seeing this with real people waits until sign-in is turned on.
- AC5: The fixed "Welcome to your homepage" line is gone, and everything below it on the home page is unchanged.
- AC6: People still get into the app without signing in, exactly as they do today.

Project Manager page: `work/project-manager/ROLE-1.html` (round 2)
Design page: `work/ui-ux-designer/ROLE-1.html` (design A)

## Requirements

1. A memory-only (non-persistable) entity `HomeGreeting` with `GreetingText` (string) and `Today` (date and time, localized). Nothing is stored.
2. A microflow `DS_HomeGreeting` returns one `HomeGreeting`. It retrieves the first `Administration.Account` where `[id = '[%CurrentUser%]']`. `GreetingText` is `Hello, <FullName>` (trimmed) when there is an account with a non-blank full name, else `Hello`. `Today` is `[%CurrentDateTime%]`. It always returns an object, so the greeting never disappears.
3. The microflow takes no input, so a caller can't ask for someone else's name. Entity access is off inside it; the current-user constraint is what limits it. Allowed role: `MyFirstModule.User`, which both user roles hold.
4. `Home_Web`: the first row's `text1` goes inside a new data view `dvGreeting` fed by the microflow. `text1` stays the H1 and shows `GreetingText`, bottom spacing None. Below it, new text `txtToday`: paragraph, Detail color, showing `Today` with the custom format `EEEE, MMMM d, yyyy`. In every language the text holds only the value, so the leftover Dutch "Tekst" goes too.
5. All other rows of `Home_Web`, its allowed roles, navigation and project security stay as they are.

## Out of scope

- Turning sign-in on.
- Changing the date on a page left open past midnight; it updates the next time the page loads.
- Translating "Hello"; the app's default language is US English.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| `HomeGreeting` in the domain model, with one access rule | MyFirstModule | domain model | new entity |
| `DS_HomeGreeting` | MyFirstModule | microflow | new |
| `Home_Web` | MyFirstModule | page | modified |

## Security changes for Josh's approval

- **New access rule on `HomeGreeting`:** people with the `MyFirstModule.User` role (everyone, today) can **read** its two values, the greeting and the date. No editing, creating or deleting. It has no effect while sign-in is off; without it the greeting would be blank once sign-in is on. Claude's step.
- **New permission to run `DS_HomeGreeting`** for the same role. It only ever returns the caller's own name. Claude's step.

No row constraint on the rule: Mendix doesn't allow one on a memory-only entity.

## Approach

The page can't read the signed-in person's name by itself, so a small microflow prepares the greeting and the page shows it. The date is sent as a real date and formatted in the browser, so it follows the person's own time zone: the one saved on their account if there is one, otherwise their browser's. The app sets no default time zone, so new accounts don't get one by surprise. Build order: entity, access rule, microflow, page. The access rule is its own direct write, because the suite's access-rule helper insists on a row constraint: role `MyFirstModule.User`, create and delete off, `defaultMemberAccessRights: "None"` sent explicitly, `GreetingText` and `Today` both `ReadOnly`, no constraint. Existing first row is edited in place; nothing else on the page is written.

## Decision log

- **Decision:** a memory-only helper entity filled by a microflow.
  **Why:** it always has something to show, including for the built-in administrator, who may have no account record.
  **Alternatives:** showing the account directly (the whole greeting vanishes when there is no account).
  **Reversibility:** easy; three elements, no stored data.
- **Decision:** format the date on the page, not in the microflow.
  **Why:** AC2; the page knows the person's time zone.
  **Alternatives:** building the date as text on the server.
  **Reversibility:** easy.
- **Decision:** design A, hello as the heading with the date underneath (Josh, `work/ui-ux-designer/ROLE-1.html`).

## How we'll know it worked

- **Each criterion:**
  - AC1: open the home page in the running app; compare greeting and date with design A.
  - AC2: open it in two browsers set to time zones 25 hours apart (Kiritimati, Pago Pago); each shows its own date.
  - AC3: the running app with sign-in off shows exactly "Hello".
  - AC4: read the finished microflow for the current-user constraint and the name rule, including an empty and a spaces-only name. **Not proven with real people** until sign-in is on: the name itself, the no-name case for a real account, and that ordinary users are allowed to see the greeting. QA reports it that way.
  - AC5: compare the page before and after; only the first row differs.
  - AC6: the app opens straight on the home page with no sign-in screen.
- **Claude checks:** error check clean on the domain model, the microflow and the page. Read back: the access rule holds exactly the values under Approach; the microflow allows exactly `MyFirstModule.User`; `text1` and `txtToday` hold only the value in every language.
- **Claude runs:** the local build and app; the home page beside the approved design, at desktop and phone width. No unit tests: the app has no unit testing module.
- **Needs Josh:** nothing during the build. Later, when sign-in is turned on: sign in as two ordinary users, one with a full name and one without, and as someone with a time zone saved on their account, and look at the greeting and date.
- **Demo** (local app, during QA): sign-in off; open the app and see the greeting and date; edge case: the far-apart time zones. **Start screens:** the app's opening page and the Home menu item, both of which open `Home_Web`.

## Review

**Tier:** risk surface — it adds an access rule and a permission to run a microflow.
**Level:** 4 — the tier's minimum; the change itself is small. Angles: who can read what (now, and once sign-in is on); greeting and date correctness; page unchanged elsewhere.
**Plan critique:** done; four findings, all accepted and changed above.

1. The access-rule helper refuses a rule with no row constraint, so the build would have stalled. Accepted: written directly and read back.
2. A time zone saved on an account may win over the browser's. Accepted: the app's default is empty (checked in the saved settings); a later check is added.
3. Several signed-in failures can't be seen while sign-in is off. Accepted: read-backs added, the unproven list spelled out, the later check widened.
4. Nothing checked the leftover Dutch text. Accepted: read-back added.

## Status

Release Manager. Built, reviewed at level 4 (no blockers), QA done 2026-12-22; app stopped again. Not committed.

- Review should-fix, open until the commit: keep `work/` out of it, and include the new microflow file `mprcontents/87/21/`.
- QA: AC1, AC2, AC3, AC5, AC6 met; AC4 not checked (needs sign-in on). Unit tests not run: no Unit Testing module.
- Evidence: `work/prove/ROLE-1.html`; `Desktop/artifacts/recordings/spb-throwaway/role-1/home-greeting.webm`.

Next: Josh approves the summary, then commit and push through version-control.
