/**
 * Initialises the REAL Mendix client modules the way startApp() does, for tests that run the
 * client's own functions as the oracle (expression functions, attribute formatters):
 * - the system texts, from the project's deployment/web/index.js (a Boolean's "Yes" / "No");
 * - the locale — en_US, with the values the mirror's EN_US uses (src/expr/format.ts: the locale is
 *   the one thing not in the build; the client gets it from the session at login), HALF_UP rounding
 *   (model.mdp RoundingMode) and decimal scale 8;
 * - the enumerations THE MIRROR reads (src/data/enumerations.ts: the model's, with the app's proposed
 *   ones from fixtures/data/enumerations.proposed.json laid over them), for DefaultEnumFormatter.
 *   Captions are design data, not client behaviour, so the oracle formats with the same table the
 *   mirror does. (../S4/client-env.ts registers the model's alone; the client keeps the FIRST
 *   registration of each enumeration, so a test needing the proposed ones imports this instead.)
 * Import it for its side effect (top-level await: the client chunks are found by name, ../S4/client-chunks.ts).
 * Idempotent in practice (each call replaces the same values). Needs the app's build: import it only
 * behind ../S4/build.ts's check.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { s as setSystemTexts } from "mendix-internal/system-texts";
import { s as startupLocalization } from "mendix-internal/localization";
import { loadConfig } from "../../../src/config.ts";
import { EN_US } from "../../../src/expr/format.ts";
import { ENUMERATIONS } from "../../../src/data/enumerations.ts";
import { clientExports } from "../S4/client-chunks.ts";

const indexSource = readFileSync(resolve(loadConfig().checkout, "deployment", "web", "index.js"), "utf8");
const startApp = /startApp\((\{[\s\S]*\})\);?[\t\n\r ]*$/.exec(indexSource);
if (!startApp?.[1]) throw new Error("deployment/web/index.js has no startApp({...})");
setSystemTexts((JSON.parse(startApp[1]) as { systemTexts: Record<string, string[]> }).systemTexts);

startupLocalization(
  {
    code: "en_US",
    languageTag: "en-US",
    firstDayOfWeek: EN_US.weekStartsOn,
    dates: {
      months: [...EN_US.months],
      shortMonths: [...EN_US.shortMonths],
      weekdays: [...EN_US.weekdays],
      shortWeekdays: [...EN_US.shortWeekdays],
      dayPeriods: [...EN_US.dayPeriods],
      eras: ["BC", "AD"],
    },
    patterns: { ...EN_US.patterns },
    nanoflowPatterns: { ...EN_US.nanoflowPatterns },
    numbers: { ...EN_US.numbers },
  },
  "HALF_UP",
  8,
);

const { addEnumerations } = await clientExports(["addEnumerations"]);
(addEnumerations as (e: Record<string, Array<[string, string]>>) => void)(
  Object.fromEntries(Object.entries(ENUMERATIONS).map(([name, values]) => [name, values.map((v) => [v.value, v.caption] as [string, string])])),
);
