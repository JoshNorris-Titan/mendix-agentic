/**
 * P4 step 1a — `src/data/xpath.ts` understands a FLOW's variables: every constraint shape a generated
 * flow's retrieve uses EVALUATES (so "parses" is not mistaken for "works") — `[Assoc = $Var]`,
 * `[id = $currentUser]`, `[id != $Var]`, `[Attr >= $Var]` / `[Attr < $Var]`, a multi-step association
 * path compared with a variable, `[System.Session_User = $currentSession]`, and the token form
 * `'[%CurrentUser%]'` with or without a variable lookup — and nothing is guessed: an unknown variable is
 * an error, a context with no lookup refuses a variable, `$` with no name is refused at parse time.
 *
 * Suite test (SPB-172): split from Titan Time's test/P4/xpath-flow-variables.test.ts. Which constraints
 * that app's flows hold (their count and shapes) stays in its own file. Nothing is picked from the app:
 * the constraints run on the synthetic app in ../P1/sample.ts, the same in every mirror.
 */
import { describe, expect, it, vi } from "vitest";
import type { Dataset } from "../../../src/data/dataset.ts";
import { parseDate, type MirrorObject } from "../../../src/data/store.ts";
import { storeFor } from "../../../src/data/world.ts";
import { CURRENT_SESSION, matchesXPath, parseXPath, XPathUnsupportedError, type XPathContext } from "../../../src/data/xpath.ts";
import type { Value } from "../../../src/expr/evaluate.ts";
import { SAMPLE_DATASET } from "../P1/sample.ts";

// The synthetic `Sample` module (../P1/sample.ts) next to the app's own domain model and enumerations.
vi.mock("../../../fixtures/domain/index.ts", async (orig) => (await import("../P1/sample.ts")).withSampleDomain(await orig()));
vi.mock("../../../fixtures/data/enumerations.json", async (orig) => (await import("../P1/sample.ts")).withSampleEnumerations(await orig()));

const SAMPLE_DATA = SAMPLE_DATASET as unknown as Dataset;
const store = storeFor(SAMPLE_DATA);
const marcus = store.require("acct-marcus");
const harper = store.require("acct-harper");
const now = parseDate(SAMPLE_DATA.now);

/**
 * THE SEAM: a flow's variables reach the evaluator as `XPathContext.variable`. A generated flow passes
 * its own scope here; a page source passes `src/data/runtime.ts`'s lookup.
 */
const contextFor = (user: MirrorObject | undefined, variables: Record<string, Value>): XPathContext => ({
  store,
  currentUser: user,
  now,
  variable: (name) => {
    if (!(name in variables)) throw new Error(`the flow has no variable $${name}`);
    return variables[name];
  },
});
/** The viewing user is Marcus unless a test says otherwise. */
const flowContext = (variables: Record<string, Value>): XPathContext => contextFor(marcus, variables);

const ids = (entity: string, xpath: string, ctx: XPathContext) =>
  store
    .all(entity)
    .filter((o) => matchesXPath(parseXPath(xpath), o, ctx))
    .map((o) => o.$id);

describe("P4 step 1a — each shape a flow's retrieve uses evaluates", () => {
  it("[Assoc = $Var] — the entries of a timesheet", () => {
    const timesheet = store.require("ts-marcus-0906");
    const got = ids("Sample.AssignmentEntry", "[Sample.AssignmentEntry_Timesheet = $Timesheet]", flowContext({ Timesheet: timesheet }));
    expect(got).toEqual(["ae-marcus-0906-beacon"]);
    expect(ids("Sample.AssignmentEntry", "[Sample.AssignmentEntry_Timesheet = $Timesheet]", flowContext({ Timesheet: store.require("ts-marcus-0830") }))).toEqual([]);
  });

  it("[id = $currentUser] retrieves exactly the viewing user", () => {
    expect(ids("Sample.Account", "[id = $currentUser]", flowContext({}))).toEqual(["acct-marcus"]);
    // A role with no user retrieves nothing, rather than everyone.
    expect(ids("Sample.Account", "[id = $currentUser]", contextFor(undefined, {}))).toEqual([]);
  });

  it("[id != $Var] excludes the object being edited", () => {
    const self = store.require("proj-titan");
    const customer = store.follow(self, "Sample.Project_Customer").objects[0]!;
    const others = ids("Sample.Project", "[Sample.Project_Customer = $Customer][id != $Project]", flowContext({ Customer: customer, Project: self }));
    const all = ids("Sample.Project", "[Sample.Project_Customer = $Customer]", flowContext({ Customer: customer, Project: self }));
    expect(all).toEqual(["proj-titan", "proj-zephyr"]);
    expect(others).toEqual(["proj-zephyr"]);
  });

  it("[Attr >= $Var] and [Attr < $Var] — a week window", () => {
    const got = ids(
      "Sample.Timesheet",
      "[Sample.Timesheet_Account = $Account][StartDate >= $StartDate][StartDate < $StartDateEnd]",
      flowContext({ Account: marcus, StartDate: parseDate("2026-08-30"), StartDateEnd: parseDate("2026-09-06") }),
    );
    expect(got).toEqual(["ts-marcus-0830"]);
  });

  it("a multi-step association path compared with a variable", () => {
    const xpath = "[\n  (\n    Sample.AssignmentEntry_Timesheet/Sample.Timesheet/Sample.Timesheet_Account/Sample.Account = $Account\n    and TotalHours = 8\n  )\n]";
    expect(ids("Sample.AssignmentEntry", xpath, flowContext({ Account: marcus }))).toEqual(["ae-marcus-0906-beacon"]);
    // Someone else's entries are not in it.
    expect(ids("Sample.AssignmentEntry", xpath, flowContext({ Account: harper }))).toEqual([]);
  });

  it("[System.Session_User = $currentSession] retrieves the viewer's account", () => {
    const xpath = "[\n  (\n    System.Session_User = $currentSession\n  )\n]";
    expect(ids("Sample.Account", xpath, flowContext({}))).toEqual(["acct-marcus"]);
    expect(ids("Sample.Account", xpath, contextFor(harper, {}))).toEqual(["acct-harper"]);
    // No user signed in: no account.
    expect(ids("Sample.Account", xpath, contextFor(undefined, {}))).toEqual([]);
    // `$currentSession` is the mirror's one session, and it is never a flow variable.
    expect(CURRENT_SESSION.$entity).toBe("System.Session");
    expect(ids("Sample.Account", xpath, { store, currentUser: marcus, now })).toEqual(["acct-marcus"]);
  });

  it("[Assoc = '[%CurrentUser%]'] — the token form still works, with or without a variable lookup", () => {
    const xpath = "[Sample.Timesheet_Account = '[%CurrentUser%]']";
    const withLookup = ids("Sample.Timesheet", xpath, flowContext({}));
    const withoutLookup = ids("Sample.Timesheet", xpath, { store, currentUser: marcus, now });
    expect(withLookup).toEqual(withoutLookup);
    expect(withLookup).toHaveLength(6);
    expect(withLookup).not.toContain("ts-harper-0906");
  });
});

describe("P4 step 1a — nothing is guessed", () => {
  it("a variable the scope does not know is an error, not an empty result", () => {
    expect(() => ids("Sample.Timesheet", "[Sample.Timesheet_Account = $Nope]", flowContext({}))).toThrow(/no variable \$Nope/);
  });

  it("a context with no variable lookup still refuses a real variable", () => {
    expect(() => ids("Sample.Timesheet", "[Sample.Timesheet_Account = $Account]", { store, currentUser: marcus, now })).toThrow(XPathUnsupportedError);
  });

  it("`$` with no name is still refused at parse time", () => {
    expect(() => parseXPath("[Status = $]")).toThrow(XPathUnsupportedError);
    expect(() => parseXPath("[Status = $ Var]")).toThrow(XPathUnsupportedError);
  });

  it("$currentUser resolves even when the scope's lookup does not know it", () => {
    expect(ids("Sample.Account", "[id = $currentUser]", flowContext({}))).toEqual(["acct-marcus"]);
  });
});
