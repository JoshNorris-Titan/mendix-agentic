/**
 * A small SYNTHETIC domain model for the suite's data-layer tests, built with the engine's own
 * `new DomainModel([...])` (which takes the raw module JSON the pull writes), so the tests need nothing
 * from the app's domain. The System members (System.User, System.UserRole, System.UserRoles, …) are
 * added by DomainModel itself, as in every app.
 *
 *   Sample.Customer   CompanyName (String)
 *   Sample.Project    Name (String), NeedsLineItems (Boolean), Status (String), TotalHours (Integer),
 *                     StartDate / EndDate (DateTime)
 *   Sample.Entry      Hours (Integer), Note (String)
 *   Sample.Account    FullName (String), generalizes System.User
 *   Sample.Helper     LastSavedDT (DateTime)
 *   Sample.Partner
 *
 *   Sample.Project_Customer   Project → Customer, Reference, owner Default
 *   Sample.Project_Account    Project → Account,  Reference, owner Default
 *   Sample.Project_Manager    Project → Account,  Reference, owner Default
 *   Sample.Entry_Project      Entry → Project,    Reference, owner Default
 *   Sample.Helper_Partner     Helper → Partner,   Reference, owner Both
 *
 * There are no enumeration attributes: the store checks an enumeration value against the app's own
 * enumerations (src/data/enumerations.ts), so a test that needs one picks a real one.
 */
import { DomainModel } from "../../../src/data/domain.ts";

type Kind = "String" | "Boolean" | "Integer" | "Decimal" | "DateTime" | "Enumeration";

const TYPE: Record<Kind, string> = {
  String: "DomainModels$StringAttributeType",
  Boolean: "DomainModels$BooleanAttributeType",
  Integer: "DomainModels$IntegerAttributeType",
  Decimal: "DomainModels$DecimalAttributeType",
  DateTime: "DomainModels$DateTimeAttributeType",
  Enumeration: "DomainModels$EnumerationAttributeType",
};

export interface SampleAttribute {
  name: string;
  kind: Kind;
  /** Enumeration attributes: the qualified enumeration. */
  enumeration?: string;
}
export interface SampleEntity {
  name: string;
  attributes?: SampleAttribute[];
  generalization?: string;
}
export interface SampleAssociation {
  name: string;
  from: string;
  to: string;
  type?: "Reference" | "ReferenceSet";
  owner?: "Default" | "Both";
}

/** A one-module domain (`module`), plus the System members every domain has. */
export function sampleDomain(module: string, entities: SampleEntity[], associations: SampleAssociation[]): DomainModel {
  const index = (n: string) => {
    const i = entities.findIndex((e) => e.name === n);
    return i >= 0 ? `$id(/entities/${i})` : n; // a qualified name (System.User) passes through
  };
  return new DomainModel([
    {
      $Type: "DomainModels$DomainModel",
      $ModuleName: module,
      entities: entities.map((e) => ({
        $Type: "DomainModels$Entity",
        $QualifiedName: `${module}.${e.name}`,
        name: e.name,
        generalization: e.generalization
          ? { $Type: "DomainModels$Generalization", generalization: e.generalization }
          : { $Type: "DomainModels$NoGeneralization", persistable: true },
        attributes: (e.attributes ?? []).map((a) => ({
          $QualifiedName: `${module}.${e.name}.${a.name}`,
          name: a.name,
          type: { $Type: TYPE[a.kind], ...(a.enumeration ? { enumeration: a.enumeration } : {}) },
          value: { defaultValue: "" },
        })),
      })),
      associations: associations.map((a) => ({
        $Type: "DomainModels$Association",
        $QualifiedName: `${module}.${a.name}`,
        name: a.name,
        type: a.type ?? "Reference",
        owner: a.owner ?? "Default",
        parent: index(a.from),
        child: index(a.to),
      })),
      crossAssociations: [],
    } as never,
  ]);
}

export const SAMPLE: DomainModel = sampleDomain(
  "Sample",
  [
    { name: "Customer", attributes: [{ name: "CompanyName", kind: "String" }] },
    {
      name: "Project",
      attributes: [
        { name: "Name", kind: "String" },
        { name: "NeedsLineItems", kind: "Boolean" },
        { name: "Status", kind: "String" },
        { name: "TotalHours", kind: "Integer" },
        { name: "StartDate", kind: "DateTime" },
        { name: "EndDate", kind: "DateTime" },
      ],
    },
    {
      name: "Entry",
      attributes: [
        { name: "Hours", kind: "Integer" },
        { name: "Note", kind: "String" },
      ],
    },
    { name: "Account", attributes: [{ name: "FullName", kind: "String" }], generalization: "System.User" },
    { name: "Helper", attributes: [{ name: "LastSavedDT", kind: "DateTime" }] },
    { name: "Partner" },
  ],
  [
    { name: "Project_Customer", from: "Project", to: "Customer" },
    { name: "Project_Account", from: "Project", to: "Account" },
    { name: "Project_Manager", from: "Project", to: "Account" },
    { name: "Entry_Project", from: "Entry", to: "Project" },
    { name: "Helper_Partner", from: "Helper", to: "Partner", owner: "Both" },
  ],
);
