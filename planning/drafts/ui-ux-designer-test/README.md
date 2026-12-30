# UI/UX Designer test

Four made-up requests about the throwaway app's user screens. All run with the draft skill; 2 and 4 also run with plain Claude. It isn't part of the skill and
shouldn't be shared with it.

1. Open the throwaway test app: `powershell -File planning\tools\open-app.ps1 -App throwaway` (Studio Pro 11.12.6, port 7796). It has to be 11.12 to 11.16: from
   11.17 the reading tool can also change the app.
2. `node planning/drafts/ui-ux-designer-test/run.mjs --url http://localhost:7796/mcp --app "C:/Users/josh52/Mendix/spb-throwaway" --out <empty folder>`, in the background. Requests 1 to 3
   take up to 20 minutes; request 4 took about an hour. `--only 2,4` and `--arms skill` run part of it. It says at the end whether the app changed.
3. Make the blind pairs with `pair.py`, which keeps the key outside the judges' folder. Leave the plain runs' "Don't change the app" line in: removing it made one reply look invented.
4. Give two fresh agents `judge.md`, a pair, `shoot.mjs` and a folder of their own. A third fresh agent checks the skill runs against the skill's own rules.
5. Match the letters to the key, add a row below, and close the test app. Look in `Desktop\artifacts` for pages the runs saved there.

The user's own `CLAUDE.md` still reaches these runs, so replies may talk about links and page servers.

## Results

Points out of 35, skill then plain Claude.

| Date | Draft | Request 2 | Request 4 | Notes |
|---|---|---|---|---|
| 2026-12-29 | After S1 to S5, I1 to I9 and the AI look list | 31 to 27, 29 to 26 | 30 to 24, 30 to 24 | Judges 60 to 70% sure. Wide designs cut off on the page; opening message skipped at levels 1 to 3; level 5 took about 56 minutes. |
| 2026-12-29 | After F1 to F9 | 31 (old draft 26, plain 27) | 31 (old draft 26, plain 21) | One judge each, all three versions at once, 70 to 75% sure. First page in 7.4 and 48 minutes. The opening message was skipped again, then moved to the skill's first words; a short check of all four requests showed it each time. |

The runs switch background work off so a run waits for its helpers. That also makes messages to several helpers go one after another, so level 5 looks slower here than it is.
