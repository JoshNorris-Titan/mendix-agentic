/**
 * P1's synthetic app: a domain module, its enumeration and a sample dataset, all named `Sample.*`, so the
 * data-layer tests (the session, the world, the flow registry, filters) run the same in every app's
 * mirror, whatever its own domain model and sample data hold.
 *
 * A test file puts the module next to the app's own with `vi.mock` (Vitest hoists it above the
 * imports, so src/data/domain.ts and src/data/enumerations.ts see it from the start):
 *
 *   vi.mock("../../../fixtures/domain/index.ts", async (orig) => withSampleDomain(await orig()));
 *   vi.mock("../../../fixtures/data/enumerations.json", async (orig) => withSampleEnumerations(await orig()));
 *
 * and hands SAMPLE_DATASET to `createWorld` / `createRuntime({ dataset })` instead of the app's
 * fixtures/data/sample.json. This file imports nothing from the engine, so the mocks can load it.
 *
 * The shapes are the ones the pull writes (fixtures/domain/*.json) and the dataset's (src/data/dataset.ts).
 */

const attr = (entity: string, name: string, $Type: string, extra: Record<string, unknown> = {}, defaultValue = "") => ({
  $Type: "DomainModels$Attribute",
  $QualifiedName: `${entity}.${name}`,
  name,
  type: { $Type, ...extra },
  value: { $Type: "DomainModels$StoredValue", defaultValue },
});
const str = (e: string, n: string) => attr(e, n, "DomainModels$StringAttributeType", { length: 200 });
const dec = (e: string, n: string) => attr(e, n, "DomainModels$DecimalAttributeType", {}, "0");
const int = (e: string, n: string) => attr(e, n, "DomainModels$IntegerAttributeType", {}, "0");
const date = (e: string, n: string) => attr(e, n, "DomainModels$DateTimeAttributeType", { localizeDate: false });
const entity = (q: string, attributes: unknown[], generalization: Record<string, unknown> = { $Type: "DomainModels$NoGeneralization", persistable: true }) => ({
  $Type: "DomainModels$Entity",
  $QualifiedName: q,
  name: q.slice(q.indexOf(".") + 1),
  generalization,
  attributes,
});
const assoc = (q: string, parent: string, child: string) => ({ $Type: "DomainModels$Association", $QualifiedName: q, type: "Reference", owner: "Default", parent, child });

export const STATUS = "Sample.ENUM_TimesheetStatus";

/** The `Sample` module's domain model. */
export const SAMPLE_DOMAIN = {
  $Type: "DomainModels$DomainModel",
  $ModuleName: "Sample",
  entities: [
    entity("Sample.Customer", [str("Sample.Customer", "CompanyName"), str("Sample.Customer", "ContactEmail")]),
    entity("Sample.Project", [str("Sample.Project", "Name")]),
    entity("Sample.Account", [str("Sample.Account", "FullName")], { $Type: "DomainModels$Generalization", generalization: "System.User" }),
    entity("Sample.Timesheet", [
      date("Sample.Timesheet", "StartDate"),
      attr("Sample.Timesheet", "Status", "DomainModels$EnumerationAttributeType", { enumeration: STATUS }),
      int("Sample.Timesheet", "Projects"),
      dec("Sample.Timesheet", "Monday"),
      dec("Sample.Timesheet", "TotalHours"),
    ]),
    entity("Sample.TimesheetHelper", [dec("Sample.TimesheetHelper", "TotalHours")], { $Type: "DomainModels$NoGeneralization", persistable: false }),
    entity("Sample.AssignmentEntry", [dec("Sample.AssignmentEntry", "TotalHours")]),
    entity("Sample.LoginHelper", [str("Sample.LoginHelper", "Username")], { $Type: "DomainModels$NoGeneralization", persistable: false }),
  ],
  associations: [
    assoc("Sample.Project_Customer", "Sample.Project", "Sample.Customer"),
    assoc("Sample.Timesheet_Account", "Sample.Timesheet", "Sample.Account"),
    assoc("Sample.TimesheetHelper_Timesheet", "Sample.TimesheetHelper", "Sample.Timesheet"),
    assoc("Sample.AssignmentEntry_Timesheet", "Sample.AssignmentEntry", "Sample.Timesheet"),
  ],
};

/** The module's one enumeration. */
export const SAMPLE_ENUMERATIONS = {
  [STATUS]: ["Draft", "Awaiting_Approval", "Approved", "Rejected", "Awaiting_Export"].map((value) => ({ value, caption: value.replace(/_/g, " ") })),
};

/** For `vi.mock` of fixtures/domain/index.ts: the app's modules, then `Sample`. */
export function withSampleDomain(real: { DOMAIN_MODULES: readonly unknown[] }) {
  return { ...real, DOMAIN_MODULES: [...real.DOMAIN_MODULES, SAMPLE_DOMAIN] };
}

/** For `vi.mock` of fixtures/data/enumerations.json: the app's enumerations, then `Sample`'s. */
export function withSampleEnumerations(real: { default: { enumerations?: Record<string, unknown> } }) {
  const table = { ...real.default, enumerations: { ...(real.default.enumerations ?? {}), ...SAMPLE_ENUMERATIONS } };
  return { ...real, default: table };
}

/** The page the runtime tests render on; its `TimesheetHelper` parameter is bound in the dataset. */
export const SAMPLE_PAGE = "Sample.Dashboard";

/** The roles of the synthetic app. Consultant is `acct-marcus`, HR is `acct-harper`. */
export const CONSULTANT = "Consultant";
export const HR = "HR";

const week = (id: string, start: string, status: string | undefined, projects: number, monday: string, total: string | undefined, account = "acct-marcus") => ({
  $id: id,
  StartDate: start,
  ...(status ? { Status: status } : {}),
  Projects: projects,
  Monday: monday,
  ...(total ? { TotalHours: total } : {}),
  "Sample.Timesheet_Account": account,
});

/** The synthetic dataset (src/data/dataset.ts → Dataset). */
export const SAMPLE_DATASET = {
  $comment: "test/suite/P1/sample.ts — synthetic, the same in every app",
  now: "2026-09-09T10:30:00",
  defaultRole: CONSULTANT,
  users: { [CONSULTANT]: "acct-marcus", [HR]: "acct-harper", Anonymous: "user-anonymous" },
  objects: {
    "System.User": [{ $id: "user-anonymous", Name: "anonymous" }],
    "Sample.Account": [
      { $id: "acct-marcus", Name: "demo_consultant", FullName: "Marcus Lee" },
      { $id: "acct-harper", Name: "demo_hr", FullName: "Harper Diaz" },
    ],
    "Sample.Customer": [
      { $id: "cust-zenith", CompanyName: "Zenith Industries", ContactEmail: "ap@zenith.test" },
      { $id: "cust-acme", CompanyName: "Acme Corp", ContactEmail: "billing@acme.test" },
      { $id: "cust-meridian", CompanyName: "Meridian Labs", ContactEmail: "accounts@meridian.test" },
    ],
    "Sample.Project": [
      { $id: "proj-titan", Name: "Titan Rollout", "Sample.Project_Customer": "cust-zenith" },
      { $id: "proj-apollo", Name: "Apollo Migration", "Sample.Project_Customer": "cust-acme" },
      { $id: "proj-beacon", Name: "Beacon Support", "Sample.Project_Customer": "cust-meridian" },
      { $id: "proj-zephyr", Name: "Zephyr Analytics", "Sample.Project_Customer": "cust-zenith" },
    ],
    "Sample.Timesheet": [
      week("ts-marcus-0906", "2026-09-06", "Draft", 3, "8", "28"),
      week("ts-marcus-0830", "2026-08-30", "Rejected", 1, "8", "40"),
      week("ts-marcus-0823", "2026-08-23", "Awaiting_Approval", 2, "10", "44"),
      week("ts-marcus-0816", "2026-08-16", "Approved", 1, "8", "40"),
      week("ts-marcus-0809", "2026-08-09", "Awaiting_Export", 1, "8", "40"),
      week("ts-marcus-0802", "2026-08-02", undefined, 0, "0", undefined),
      // Another user's week: a `[%CurrentUser%]` constraint must leave it out.
      week("ts-harper-0906", "2026-09-06", "Rejected", 1, "8", "40", "acct-harper"),
    ],
    "Sample.TimesheetHelper": [{ $id: "tsh-marcus", TotalHours: "28", "Sample.TimesheetHelper_Timesheet": "ts-marcus-0906" }],
    "Sample.AssignmentEntry": [{ $id: "ae-marcus-0906-beacon", TotalHours: "8", "Sample.AssignmentEntry_Timesheet": "ts-marcus-0906" }],
    "Sample.LoginHelper": [],
  },
  pages: { [SAMPLE_PAGE]: { parameters: { TimesheetHelper: "tsh-marcus" } } },
  microflows: {},
};
