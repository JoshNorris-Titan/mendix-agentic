/**
 * S4 — the XPath-constraint subset used for list data sources, over a small SYNTHETIC dataset on the
 * synthetic domain in ./sample-domain.ts (customers, projects, entries, accounts and their user
 * roles). Nothing here is app data.
 */
import { describe, expect, it } from "vitest";
import { DataStore, parseDate } from "../../../src/data/store.ts";
import { matchesXPath, parseXPath, XPathUnsupportedError } from "../../../src/data/xpath.ts";
import { SAMPLE } from "./sample-domain.ts";

const NOW = "2026-09-09T10:30:00";

const store = new DataStore(SAMPLE, {
  "System.UserRole": [
    // a role's manageable roles: Administrator → all four, Manager → Member + Manager, Member → none
    { $id: "role-admin", Name: "Administrator", "System.grantableRoles": ["role-admin", "role-manager", "role-member", "role-guest"] },
    { $id: "role-manager", Name: "Manager", "System.grantableRoles": ["role-member", "role-manager"] },
    { $id: "role-member", Name: "Member" },
    { $id: "role-guest", Name: "Guest" },
  ],
  "Sample.Account": [
    { $id: "acct-admin", Name: "admin", FullName: "Ada Admin", "System.UserRoles": ["role-admin"] },
    { $id: "acct-nadia", Name: "nadia", FullName: "Nadia Manager", "System.UserRoles": ["role-manager"] },
    { $id: "acct-marcus", Name: "marcus", FullName: "Marcus Member", "System.UserRoles": ["role-member"] },
    { $id: "acct-nora", Name: "nora", FullName: "Nora NoRole" },
  ],
  "Sample.Customer": [
    { $id: "cust-acme", CompanyName: "Acme corporation" },
    { $id: "cust-zenith", CompanyName: "Zenith" },
  ],
  "Sample.Project": [
    { $id: "p-m1", Status: "Approved", TotalHours: 40, StartDate: "2026-08-30T00:00:00", NeedsLineItems: true, "Sample.Project_Account": "acct-marcus", "Sample.Project_Customer": "cust-zenith", "Sample.Project_Manager": "acct-nadia" },
    { $id: "p-m2", Status: "Draft", TotalHours: 42, StartDate: "2026-08-23T00:00:00", NeedsLineItems: false, "Sample.Project_Account": "acct-marcus", "Sample.Project_Customer": "cust-acme" },
    { $id: "p-m3", Status: "Rejected", TotalHours: 12, StartDate: "2026-08-16T00:00:00", "Sample.Project_Account": "acct-marcus", "Sample.Project_Manager": "acct-nadia" },
    { $id: "p-m4", TotalHours: 45, "Sample.Project_Account": "acct-marcus" },
    { $id: "p-n1", Status: "Approved", TotalHours: 50, StartDate: "2026-08-30T00:00:00", NeedsLineItems: true, "Sample.Project_Account": "acct-nadia", "Sample.Project_Customer": "cust-acme" },
    { $id: "p-n2", Status: "Submitted", TotalHours: 40, StartDate: "2026-08-23T00:00:00", "Sample.Project_Account": "acct-nadia", "Sample.Project_Manager": "acct-admin" },
  ],
  "Sample.Entry": [
    { $id: "e-1", Hours: 8, "Sample.Entry_Project": "p-m1" },
    { $id: "e-2", Hours: 4, "Sample.Entry_Project": "p-m2" },
    { $id: "e-3", Hours: 2, "Sample.Entry_Project": "p-n1" },
    { $id: "e-4", Hours: 1 },
    { $id: "e-5", Hours: 6, "Sample.Entry_Project": "p-m3" },
  ],
});
const ctx = { store, currentUser: store.require("acct-marcus"), now: parseDate(NOW) };
const ids = (entity: string, xpath: string) => store.all(entity).filter((o) => matchesXPath(parseXPath(xpath), o, ctx)).map((o) => o.$id);

describe("S4 XPath subset", () => {
  it("association = '[%CurrentUser%]', != empty, and", () => {
    expect(ids("Sample.Project", "[\n  (\n    Sample.Project_Account = '[%CurrentUser%]'\n    and StartDate != empty\n  )\n]")).toEqual(["p-m1", "p-m2", "p-m3"]);
  });

  it("string and number comparisons, or, not(), multiple brackets", () => {
    expect(ids("Sample.Project", "[Status = 'Approved' or Status = 'Rejected']")).toEqual(["p-m1", "p-m3", "p-n1"]);
    expect(ids("Sample.Project", "[Sample.Project_Account = '[%CurrentUser%]'][not(Status = empty)][TotalHours >= 40]")).toEqual(["p-m1", "p-m2"]);
  });

  it("paths through associations are existential; bare paths test existence; contains()", () => {
    expect(ids("Sample.Entry", "[Sample.Entry_Project/Sample.Project/NeedsLineItems = true()]")).toEqual(["e-1", "e-3"]);
    expect(ids("Sample.Entry", "[Sample.Entry_Project/Sample.Project/Sample.Project_Customer/Sample.Customer/CompanyName = 'Zenith']")).toEqual(["e-1"]);
    expect(ids("Sample.Project", "[Sample.Project_Manager]")).toEqual(["p-m1", "p-m3", "p-n2"]);
    expect(ids("Sample.Customer", "[contains(CompanyName, 'corp')]")).toEqual(["cust-acme"]);
    expect(ids("Sample.Account", "[System.UserRoles]")).toEqual(["acct-admin", "acct-nadia", "acct-marcus"]);
    expect(ids("Sample.Account", "[System.UserRoles/System.UserRole/Name = 'Manager']")).toEqual(["acct-nadia"]);
    expect(ids("Sample.Project", "[StartDate < '[%CurrentDateTime%]']")).toEqual(["p-m1", "p-m2", "p-m3", "p-n1", "p-n2"]);
  });

  it("[reversed()] follows an association against its direction (an account page's grantable roles)", () => {
    const grantable = "[System.grantableRoles[reversed()]/System.UserRole/System.UserRoles = '[%CurrentUser%]']";
    const as = (account: string) => store.all("System.UserRole").filter((o) => matchesXPath(parseXPath(grantable), o, { ...ctx, currentUser: store.require(account) })).map((o) => o.$id);
    expect(as("acct-admin")).toEqual(["role-admin", "role-manager", "role-member", "role-guest"]);
    expect(as("acct-nadia")).toEqual(["role-manager", "role-member"]);
    expect(as("acct-marcus")).toEqual([]);
    expect(ids("System.UserRole", "[System.UserRoles[reversed()]/Sample.Account/Name = 'nadia']")).toEqual(["role-manager"]);
    // (Forward, without the marker, store.follow's self-association rule applies — forward from a role
    // that stores the pair, backward from one that does not — so it is not asserted here.)
    expect(() => parseXPath("[Name[reversed()] = 'x']")).not.toThrow();
    expect(() => ids("System.UserRole", "[Name[reversed()] = 'x']")).toThrow(XPathUnsupportedError);
  });

  it("refuses what it does not support, instead of guessing", () => {
    // `$Variable` PARSES (flow variables); a context with no variable lookup still refuses to evaluate it,
    // which is the behaviour a page source had before.
    expect(() => matchesXPath(parseXPath("[Status = $Variable]"), store.require("p-m1"), ctx)).toThrow(XPathUnsupportedError);
    expect(() => ids("Sample.Project", "[StartDate > '[%BeginOfCurrentWeek%]']")).toThrow(XPathUnsupportedError);
  });
});

describe("Gate 3 R6 — a comparison through an association path that reaches NO object is false", () => {
  // Mendix docs, XPath not(): "[Sales.Customer_Order/Sales.Order/TotalPrice <= 30000] returns only
  // customers with at least one order … excluding those with no orders"; only not(…) includes them.
  const small = new DataStore(SAMPLE, {
    "Sample.Customer": [{ $id: "c-zenith", CompanyName: "Zenith" }, { $id: "c-acme", CompanyName: "Acme" }],
    "Sample.Project": [
      { $id: "p-zenith", Name: "Z", "Sample.Project_Customer": "c-zenith" },
      { $id: "p-acme", Name: "A", "Sample.Project_Customer": "c-acme" },
      { $id: "p-none", Name: "N" },
    ],
  });
  const sctx = { store: small, currentUser: undefined, now: parseDate(NOW) };
  const projects = (xpath: string) => small.all("Sample.Project").filter((o) => matchesXPath(parseXPath(xpath), o, sctx)).map((o) => o.$id);

  it("`!=` does not match a project with no customer (the reviewer's case)", () => {
    expect(projects("[Sample.Project_Customer/Sample.Customer/CompanyName != 'Zenith']")).toEqual(["p-acme"]);
  });

  it("… but not(… = …) does, as the docs say", () => {
    expect(projects("[not(Sample.Project_Customer/Sample.Customer/CompanyName = 'Zenith')]")).toEqual(["p-acme", "p-none"]);
  });

  it("the other comparisons stay existential; `= empty` / `!= empty` keep their meaning", () => {
    expect(projects("[Sample.Project_Customer/Sample.Customer/CompanyName = 'Zenith']")).toEqual(["p-zenith"]);
    expect(projects("[Sample.Project_Customer/Sample.Customer/CompanyName != empty]")).toEqual(["p-zenith", "p-acme"]);
    expect(projects("[Sample.Project_Customer/Sample.Customer/CompanyName = empty]")).toEqual(["p-none"]);
  });
});

describe("Gate 3 R7 — an unterminated [% token is an error, not an endless loop", () => {
  it("[StartDate < [%CurrentDateTime] throws XPathUnsupportedError", () => {
    expect(() => parseXPath("[StartDate < [%CurrentDateTime]")).toThrow(/unterminated token/);
    expect(() => parseXPath("[%")).toThrow(XPathUnsupportedError);
  });

  it("… and a terminated one still parses", () => {
    expect(() => parseXPath("[StartDate < '[%CurrentDateTime%]']")).not.toThrow();
    expect(() => parseXPath("[StartDate < [%CurrentDateTime%]]")).not.toThrow();
  });
});
