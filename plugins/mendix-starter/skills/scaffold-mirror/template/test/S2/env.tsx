/**
 * S2 test environment.
 *
 * ORACLE SIDE — initialises the real Mendix client modules the way startApp() does, so the real
 * widgets render outside the client:
 * - system texts from the project's own deployment/web/index.js (ListView texts);
 * - the locale (DatePicker reads `languageTag` in its constructor). Only the fields the closed
 *   DatePicker reads are real; month/day names are not used unless the calendar opens.
 *
 * MIRROR SIDE — `mirror(el, opts)` wraps a mirror tree in the providers a page would have: the
 * page name (so widget ids are `p.Main.S2Test.{name}`), a static data resolver, and optionally
 * the form settings a DataView gives its inputs.
 */
import indexSource from "@checkout/deployment/web/index.js?raw";
import { s as setSystemTexts } from "mendix-internal/system-texts";
import { s as startupLocalization } from "mendix-internal/localization";
import type { ReactElement, ReactNode } from "react";
import { FormContext, type FormSettings } from "../../src/components/form.ts";
import {
  DataContext,
  ExpressionContext,
  PageContext,
  staticDataResolver,
  type DataResolver,
  type ExpressionEvaluator,
  type StaticDataSpec,
} from "../../src/context.ts";

const startApp = /startApp\((\{[\s\S]*\})\);?[\t\n\r ]*$/.exec(indexSource);
if (!startApp?.[1]) throw new Error("deployment/web/index.js has no startApp({...})");
setSystemTexts((JSON.parse(startApp[1]) as { systemTexts: Record<string, string[]> }).systemTexts);

startupLocalization(
  {
    code: "en_US",
    languageTag: "en-US",
    firstDayOfWeek: 0,
    dates: { months: [], shortMonths: [], weekdays: [], shortWeekdays: [], dayPeriods: ["AM", "PM"], eras: [] },
    patterns: { date: "M/d/yyyy", datetime: "M/d/yyyy h:mm a", time: "h:mm a" },
    numbers: { decimalSeparator: ".", groupingSeparator: "," },
  },
  "HALF_UP",
  8,
);

/** The page every mirror case renders on. */
export const PAGE = "Main.S2Test";

/** The compiled widget id (and the mirror's element id outside list items) for `name`. */
export function wid(name: string): string {
  return `p.${PAGE}.${name}`;
}

export interface MirrorOptions {
  data?: DataResolver | StaticDataSpec;
  form?: FormSettings;
  /** An expression evaluator; default: none installed (literals only). */
  evaluator?: ExpressionEvaluator;
}

/** A stub evaluator: each expression source maps to its value; an unknown source throws. */
export function stubEvaluator(values: Readonly<Record<string, string | boolean>>): ExpressionEvaluator {
  return {
    evaluate({ source }) {
      const v = values[source];
      if (v === undefined) throw new Error(`stubEvaluator: no value for expression ${source}`);
      return v;
    },
  };
}

export function mirror(el: ReactElement, opts: MirrorOptions = {}): ReactElement {
  const data = opts.data && "attribute" in opts.data && typeof opts.data.attribute === "function"
    ? (opts.data as DataResolver)
    : staticDataResolver((opts.data ?? {}) as StaticDataSpec);
  let tree: ReactNode = el;
  if (opts.form) tree = <FormContext.Provider value={opts.form}>{tree}</FormContext.Provider>;
  if (opts.evaluator) tree = <ExpressionContext.Provider value={opts.evaluator}>{tree}</ExpressionContext.Provider>;
  return (
    <PageContext.Provider value={{ qualifiedName: PAGE }}>
      <DataContext.Provider value={data}>{tree}</DataContext.Provider>
    </PageContext.Provider>
  );
}
