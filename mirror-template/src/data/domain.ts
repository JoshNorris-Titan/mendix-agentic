/**
 * The domain model, as the mirror needs it: every entity's attributes (name, type, default) and
 * every association (owner side, target, Reference / ReferenceSet). Read from the live-model
 * snapshots in `fixtures/domain/` (`ped_read_document` on `Main`, `Administration` and `Core` —
 * `Core` for `Core.LoginHelper`, which the app's login page is a data view over), plus the
 * few `System` members the pages reach (System.User, System.UserRole, System.FileDocument,
 * System.Image, and the `System.owner` / `System.changedBy` / createdDate / changedDate members an
 * entity gets from its generalization flags). The System entries are written here by hand — the
 * System module is not in the fixtures — and are marked as such.
 */
// Every module's domain model the pull wrote (fixtures/domain/*.json), listed in a generated index.
import { DOMAIN_MODULES } from "../../fixtures/domain/index.ts";

export type AttributeKind =
  | "String"
  | "HashString"
  | "Boolean"
  | "Integer"
  | "Long"
  | "AutoNumber"
  | "Decimal"
  | "DateTime"
  | "Enumeration"
  | "Binary";

export interface AttributeInfo {
  /** Qualified: "Main.Timesheet.Status". */
  qualifiedName: string;
  name: string;
  kind: AttributeKind;
  /** Enumeration attributes: "Main.ENUM_TimesheetStatus". */
  enumeration?: string;
  /** String attributes: the declared length (0 = unlimited). */
  length?: number;
  /** DateTime attributes: *Localize*. */
  localizeDate?: boolean;
  /** The stored default, as the model writes it ("" = none). */
  defaultValue: string;
  /** True for members written here by hand (System module), not read from a fixture. */
  builtin?: boolean;
}

export interface AssociationInfo {
  /** Qualified: "Main.Timesheet_Account". */
  qualifiedName: string;
  /** The entity that stores the reference (the model's `parent`). */
  from: string;
  /** The referenced entity (the model's `child`). */
  to: string;
  type: "Reference" | "ReferenceSet";
  /** "Default": `from` owns it; "Both": both sides own it. */
  owner: "Default" | "Both";
  builtin?: boolean;
}

export interface EntityInfo {
  qualifiedName: string;
  /** The generalization, e.g. "System.User" for Administration.Account. */
  generalization?: string;
  persistable: boolean;
  attributes: ReadonlyMap<string, AttributeInfo>;
  builtin?: boolean;
}

interface RawAttributeType {
  $Type: string;
  enumeration?: string;
  length?: number;
  localizeDate?: boolean;
}
interface RawEntity {
  $QualifiedName: string;
  name: string;
  generalization: { $Type: string; generalization?: string; persistable?: boolean; hasCreatedDate?: boolean; hasChangedDate?: boolean; hasOwner?: boolean; hasChangedBy?: boolean };
  attributes: Array<{ $QualifiedName: string; name: string; type: RawAttributeType; value?: { defaultValue?: string } }>;
}
interface RawAssociation {
  $QualifiedName: string;
  type: string;
  owner: string;
  parent: string;
  child: string;
}
interface RawDomain {
  $ModuleName: string;
  entities: RawEntity[];
  associations: RawAssociation[];
  crossAssociations?: RawAssociation[];
}

const KIND_BY_TYPE: Readonly<Record<string, AttributeKind>> = {
  DomainModels$StringAttributeType: "String",
  DomainModels$HashedStringAttributeType: "HashString",
  DomainModels$BooleanAttributeType: "Boolean",
  DomainModels$IntegerAttributeType: "Integer",
  DomainModels$LongAttributeType: "Long",
  DomainModels$AutoNumberAttributeType: "AutoNumber",
  DomainModels$DecimalAttributeType: "Decimal",
  DomainModels$DateTimeAttributeType: "DateTime",
  DomainModels$EnumerationAttributeType: "Enumeration",
  DomainModels$BinaryAttributeType: "Binary",
};

export class DomainModel {
  readonly entities = new Map<string, EntityInfo>();
  readonly associations = new Map<string, AssociationInfo>();

  constructor(domains: readonly RawDomain[]) {
    for (const d of domains) this.addModule(d);
    this.addSystem();
  }

  private addModule(d: RawDomain): void {
    const byIndex = d.entities.map((e) => e.$QualifiedName);
    const resolveEntity = (ref: string): string => {
      const m = /^\$id\(\/entities\/(\d+)\)$/.exec(ref);
      if (!m) return ref;
      const q = byIndex[Number(m[1])];
      if (!q) throw new Error(`domain ${d.$ModuleName}: unresolvable entity reference ${ref}`);
      return q;
    };
    for (const e of d.entities) {
      const attributes = new Map<string, AttributeInfo>();
      for (const a of e.attributes) {
        const kind = KIND_BY_TYPE[a.type.$Type];
        if (!kind) throw new Error(`domain: attribute ${a.$QualifiedName} has an unknown type ${a.type.$Type}`);
        attributes.set(a.name, {
          qualifiedName: a.$QualifiedName,
          name: a.name,
          kind,
          ...(a.type.enumeration ? { enumeration: a.type.enumeration } : {}),
          ...(a.type.length !== undefined ? { length: a.type.length } : {}),
          ...(a.type.localizeDate !== undefined ? { localizeDate: a.type.localizeDate } : {}),
          defaultValue: a.value?.defaultValue ?? "",
        });
      }
      const g = e.generalization;
      const hasGen = g.$Type === "DomainModels$Generalization" && g.generalization;
      if (!hasGen) {
        if (g.hasCreatedDate) attributes.set("createdDate", sysAttr(e.$QualifiedName, "createdDate", "DateTime"));
        if (g.hasChangedDate) attributes.set("changedDate", sysAttr(e.$QualifiedName, "changedDate", "DateTime"));
        if (g.hasOwner) this.addAssoc("System.owner", e.$QualifiedName, "System.User");
        if (g.hasChangedBy) this.addAssoc("System.changedBy", e.$QualifiedName, "System.User");
      }
      this.entities.set(e.$QualifiedName, {
        qualifiedName: e.$QualifiedName,
        ...(hasGen ? { generalization: g.generalization } : {}),
        persistable: hasGen ? true : g.persistable !== false,
        attributes,
      });
    }
    for (const a of [...d.associations, ...(d.crossAssociations ?? [])]) {
      this.associations.set(a.$QualifiedName, {
        qualifiedName: a.$QualifiedName,
        from: resolveEntity(a.parent),
        to: resolveEntity(a.child),
        type: a.type === "ReferenceSet" ? "ReferenceSet" : "Reference",
        owner: a.owner === "Both" ? "Both" : "Default",
      });
    }
  }

  /** `System.owner` etc. are per-entity in the runtime; one entry per name is enough for the mirror. */
  private addAssoc(name: string, from: string, to: string): void {
    if (!this.associations.has(name)) {
      this.associations.set(name, { qualifiedName: name, from, to, type: "Reference", owner: "Default", builtin: true });
    }
  }

  private addSystem(): void {
    const sys = (q: string, attrs: Array<[string, AttributeKind]>, generalization?: string) =>
      this.entities.set(q, {
        qualifiedName: q,
        ...(generalization ? { generalization } : {}),
        persistable: true,
        builtin: true,
        attributes: new Map(attrs.map(([n, k]) => [n, sysAttr(q, n, k)])),
      });
    sys("System.User", [
      ["Name", "String"],
      ["Password", "HashString"],
      ["LastLogin", "DateTime"],
      ["Blocked", "Boolean"],
      ["Active", "Boolean"],
      ["FailedLogins", "Integer"],
      ["WebServiceUser", "Boolean"],
      ["IsAnonymous", "Boolean"],
      ["createdDate", "DateTime"],
      ["changedDate", "DateTime"],
    ]);
    sys("System.UserRole", [
      ["ModelGUID", "String"],
      ["Name", "String"],
      ["Description", "String"],
    ]);
    // FileDocument's generalization is None with hasCreatedDate / hasChangedDate / hasOwner /
    // hasChangedBy all true (ped_read_document on the System domain model, 2026-09-15), so it has
    // the same four system members every such entity gets. Eight captions across the 59 `Main`
    // pages read `System.FileDocument.createdDate` (M5 P3).
    sys("System.FileDocument", [
      ["FileID", "AutoNumber"],
      ["Name", "String"],
      ["DeleteAfterDownload", "Boolean"],
      ["Contents", "Binary"],
      ["HasContents", "Boolean"],
      ["Size", "Long"],
      ["createdDate", "DateTime"],
      ["changedDate", "DateTime"],
    ]);
    sys("System.Image", [["PublicThumbnailPath", "String"]], "System.FileDocument");
    // Language and TimeZone (2026-09-28, CC contacts): Core.Account_New / Core.Account_Edit pick
    // them in combo boxes, whose captions read Description, and Core.SaveNewAccount sets the user's.
    sys("System.Language", [
      ["Code", "String"],
      ["Description", "String"],
    ]);
    sys("System.TimeZone", [
      ["Code", "String"],
      ["Description", "String"],
      ["RawOffset", "Integer"],
    ]);
    for (const [name, to] of [["System.User_Language", "System.Language"], ["System.User_TimeZone", "System.TimeZone"]] as const) {
      if (!this.associations.has(name)) {
        this.associations.set(name, { qualifiedName: name, from: "System.User", to, type: "Reference", owner: "Default", builtin: true });
      }
    }
    this.associations.set("System.UserRoles", {
      qualifiedName: "System.UserRoles",
      from: "System.User",
      to: "System.UserRole",
      type: "ReferenceSet",
      owner: "Default",
      builtin: true,
    });
    // A role's "manageable roles" (Project Security → user role → User management), as the runtime
    // exposes them: from a role to the roles it may grant. Core.Account_New / Core.Account_Edit
    // list the grantable roles through `System.grantableRoles[reversed()]` (src/data/xpath.ts).
    this.associations.set("System.grantableRoles", {
      qualifiedName: "System.grantableRoles",
      from: "System.UserRole",
      to: "System.UserRole",
      type: "ReferenceSet",
      owner: "Default",
      builtin: true,
    });
  }

  /** The entity, or undefined. */
  entity(qualifiedName: string): EntityInfo | undefined {
    return this.entities.get(qualifiedName);
  }

  /** The generalization chain, most specific first: Account → [Account, System.User]. */
  lineage(entity: string): string[] {
    const out: string[] = [];
    let e: string | undefined = entity;
    while (e && !out.includes(e)) {
      out.push(e);
      e = this.entities.get(e)?.generalization;
    }
    return out;
  }

  /** True when `entity` is `ancestor` or a specialization of it. */
  isA(entity: string, ancestor: string): boolean {
    return this.lineage(entity).includes(ancestor);
  }

  /** An attribute of `entity` or of one of its generalizations. */
  attribute(entity: string, name: string): AttributeInfo | undefined {
    for (const e of this.lineage(entity)) {
      const a = this.entities.get(e)?.attributes.get(name);
      if (a) return a;
    }
    return undefined;
  }

  /** An attribute by its qualified name, "Main.Timesheet.Status" (also inherited: "Administration.Account.Name"). */
  attributeByQualifiedName(qualified: string): { entity: string; info: AttributeInfo } | undefined {
    const dot = qualified.lastIndexOf(".");
    if (dot < 0) return undefined;
    const entity = qualified.slice(0, dot);
    const info = this.attribute(entity, qualified.slice(dot + 1));
    return info ? { entity, info } : undefined;
  }

  association(qualifiedName: string): AssociationInfo | undefined {
    return this.associations.get(qualifiedName);
  }
}

function sysAttr(entity: string, name: string, kind: AttributeKind): AttributeInfo {
  return { qualifiedName: `${entity}.${name}`, name, kind, defaultValue: kind === "Boolean" ? "false" : "", builtin: true };
}

let cached: DomainModel | undefined;

/** The app's domain model (Main + Administration from the fixtures, plus the System members above). */
export function appDomain(): DomainModel {
  cached ??= new DomainModel([
    mainJson as unknown as RawDomain,
    administrationJson as unknown as RawDomain,
    coreJson as unknown as RawDomain,
    emailConnectorJson as unknown as RawDomain,
    ...((proposedSt17Json as unknown as { domains: RawDomain[] }).domains),
    ...((proposedHrTablesJson as unknown as { domains: RawDomain[] }).domains),
    ...((proposedCcContactsJson as unknown as { domains: RawDomain[] }).domains),
    ...((proposedHrGroupedJson as unknown as { domains: RawDomain[] }).domains),
    ...((proposedApprovalVisitJson as unknown as { domains: RawDomain[] }).domains),
    ...((proposedReportExportJson as unknown as { domains: RawDomain[] }).domains),
    ...((proposedReportSearchJson as unknown as { domains: RawDomain[] }).domains),
    ...((proposedSentWeekFilterJson as unknown as { domains: RawDomain[] }).domains),
    ...((proposedMonthlyReportJson as unknown as { domains: RawDomain[] }).domains), // TT-765
    ...((proposedNewsJson as unknown as { domains: RawDomain[] }).domains), // TT-728
  ]);
  return cached;
}
