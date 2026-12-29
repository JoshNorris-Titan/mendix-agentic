# Project Manager test

Six made-up requests, one per level plus a passed-on one with a mistake in it. Each runs with the draft skill and with plain Claude, so you can see
what an edit to the skill changes. It isn't part of the skill and shouldn't be shared with it.

1. Open the throwaway test app: `powershell -File planning\tools\open-app.ps1 -App throwaway` (Studio Pro 11.12.6, port 7796). It has to be a
   version from 11.12 to 11.16: from 11.17 the reading tool can also change the app, so the test doesn't allow it.
2. `node planning/drafts/project-manager-test/run.mjs --url http://localhost:7796/mcp`. It takes a few minutes. Add `--only 4,5` for some of
   the requests, or `--arms skill` to skip plain Claude (then there's no pair to judge).
3. Give one or two fresh agents, with none of your session's context, `judge.md` and the `judge` folder it prints. Never show them `key.json`.
4. Match A and B to `key.json` and add a row below. Close the test app and check its files haven't changed.

One run per request is a hint, not proof: a point or two either way means nothing. Repeat a request before acting on a narrow result.

## Results

Points out of 180, skill then plain Claude.

| Date | Draft | Judge 1 | Judge 2 | Notes |
|---|---|---|---|---|
| 2026-12-29 | B1 to B8, before the reviewer's six wording fixes | 141 to 137 | 145 to 144 | Won levels 1, 2 and 4. Lost level 5 (gave no options at first) and, narrowly, the passed-on one. Split on level 3. |
| 2026-12-29 | C1 to C3 added (level 5 gives options first, small changes stay short, small first piece) | 146 to 130 | 154 to 140 | Both picked the skill for levels 1, 4 and 5, and plain Claude for the passed-on one. Most of the lead is level 1, where plain Claude tried to edit the app; without it, 120 to 114 and 126 to 124. |
| 2026-12-29 | E1 and E2 added (writes what holds either way; no new questions after "go with your recommendations") | 149 to 140 | 155 to 134 | Judge 1 picked the skill for levels 1, 2, 4 and 5; judge 2 for all six. Without level 1: 124 to 121 and 126 to 114. Both marked level 3 down for asking for a second yes. That was then fixed, and levels 1 to 4 and the passed-on one were rerun with the skill only and read, not judged. |
