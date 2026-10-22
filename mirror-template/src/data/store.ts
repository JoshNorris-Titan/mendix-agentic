/**
 * The sample-data store: objects keyed by the REAL entity, attribute and association names of the
 * domain model (src/data/domain.ts), with typed attribute access and association navigation.
 *
 * A dataset (fixtures/data/sample.json, see its `$comment`) lists objects per entity:
 *
 *   "objects": { "Main.Timesheet": [ { "$id": "ts-1", "StartDate": "2026-09-06", "Status": "Draft",
 *                                      "Main.Timesheet_Account": "acct-marcus" } ] }
 *
 * - An attribute is keyed by its short name; omitted = the domain model's default value (what a new
 *   Mendix object has): "0" numbers, false booleans, empty strings / dates / enumerations.
 * - Numbers → Big; DateTime → a Date. A date without a zone ("2026-09-06", "2026-09-06T08:30") is
 *   local wall-clock time, which is how the client presents a non-localized date; a value with a
 *   zone ("…Z", "+02:00") is taken as that instant.
 * - An association is keyed by its qualified name ON THE OWNER (`from`) side: an id, an array of ids
 *   (reference set) or null. Following it from the other side finds every owner that points back.
 *   An owner-Both association may be stored on either side (the `to` object then holds `from` ids);
 *   both directions read both (`follow`).
 * - Every attribute value is checked when the object is added: a number, a date, a boolean, one of
 *   the enumeration's values (fixtures/data/enumerations.json) — a typo such as "Aproved" is an error.
 * - `$new: true` marks an object as not yet committed (`isNew`); `$validation: { Attr: "message" }`
 *   gives an input its invalid state.
 * - `$entity` may name a specialization (e.g. an Administration.Account listed under System.User).
 *
 * READING (`ObjectView`): `get`, `require`, `all`, `value`, `follow` — the one read API. `DataStore`
 * is the SEED: built once per dataset (src/data/runtime.ts → storeFor caches it), frozen, and sealed
 * when its constructor returns (`add` then throws). Nothing ever changes it. Changes live in an
 * ObjectSession (./object-session.ts, M5 plan D6), whose committed and working views are
 * ObjectViews layered over this seed — so a cached seed can never leak one test's edits into another.
 */
import Big from "big.js";
import { UnresolvedError, type Value } from "../expr/evaluate.ts";
import type { AttributeInfo, DomainModel } from "./domain.ts";
import enumerationsJson from "../../fixtures/data/enumerations.json";
import enumerationsProposedSt17Json from "../../fixtures/data/enumerations.proposed-st17.json";
// HR dashboard tables (2026-09-28): Main.ENUM_HRDashboardSort — scripts/hr-tables-contract.mjs.
import enumerationsProposedHrTablesJson from "../../fixtures/data/enumerations.proposed-hr-tables.json";

type EnumTable = { enumerations: Record<string, Array<{ value: string; caption: string }>> };
// ST-17: proposed enumerations (fixtures/data/enumerations.proposed-st17.json) until the model has them.
const ENUMERATIONS = { ...(enumerationsJson as EnumTable).enumerations, ...(enumerationsProposedSt17Json as EnumTable).enumerations, ...(enumerationsProposedHrTablesJson as EnumTable).enumerations };

/** One sample object. */
export interface MirrorObject {
  readonly $id: string;
  readonly $entity: string;
  readonly $new?: boolean;
  readonly $validation?: Readonly<Record<string, string>>;
  readonly [member: string]: unknown;
}

export type RawObject = { $id: string; $entity?: string } & Record<string, unknown>;

export interface DatasetObjects {
  readonly [entity: string]: readonly RawObject[];
}

/** True for a store object (as opposed to any other value an expression can produce). */
export function isMirrorObject(v: unknown): v is MirrorObject {
  return typeof v === "object" && v !== null && typeof (v as MirrorObject).$id === "string" && typeof (v as MirrorObject).$entity === "string";
}

/** A DateTime default written as a token, against the dataset's clock (see ObjectView.clock). */
function tokenDefault(token: string, clock: Date | undefined, where: string): Date {
  if (!clock) throw new Error(`${where}: the default [%${token}%] needs the dataset's clock, and this store was built without one`);
  if (token === "CurrentDateTime") return new Date(clock.getTime());
  if (token === "BeginOfCurrentDay") return new Date(clock.getFullYear(), clock.getMonth(), clock.getDate());
  throw new Error(`${where}: the default [%${token}%] is not a token the mirror evaluates`);
}

/** Parses a dataset DateTime value (see the header). */
export function parseDate(raw: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(raw);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0), Number((m[7] ?? "0").padEnd(3, "0")));
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) throw new Error(`not a date: ${JSON.stringify(raw)}`);
  return d;
}

/**
 * Checks one raw object against the domain model and freezes it: unknown entities, attributes and
 * associations are rejected (never silently kept), and every attribute value must be one the
 * attribute can hold. `what` names it in an error ("sample object x", "session object x").
 */
export function checkedObject(domain: DomainModel, raw: RawObject, what = `sample object ${raw.$id}`): MirrorObject {
  const entity = raw.$entity;
  if (!entity || !domain.entity(entity)) throw new Error(`${what}: unknown entity ${String(entity)}`);
  for (const key of Object.keys(raw)) {
    if (key.startsWith("$")) continue;
    if (key.includes(".")) {
      const a = domain.association(key);
      if (!a) throw new Error(`${what}: unknown association ${key}`);
      if (!a.builtin && !domain.isA(entity, a.from) && !(a.owner === "Both" && domain.isA(entity, a.to))) {
        throw new Error(`${what} (${entity}) cannot store ${key}: it is owned by ${a.from}`);
      }
    } else {
      const info = domain.attribute(entity, key);
      if (!info) throw new Error(`${what}: ${entity} has no attribute ${key}`);
      // The value must be one the attribute can hold (a number, a date, one of the enumeration's values …).
      typedValue(info, raw[key], `${what}.${key}`);
    }
  }
  return Object.freeze({ ...raw, $entity: entity }) as MirrorObject;
}

/**
 * The read API over a set of objects — the seed (DataStore) or one of an ObjectSession's layered
 * views. Subclasses give `get` and `all`; reading an attribute and following an association are
 * the same everywhere. An object handle is a frozen snapshot: a view never changes, a new version
 * of the data is a new view.
 */
export abstract class ObjectView {
  readonly domain: DomainModel;
  /**
   * The dataset's frozen clock, for a DateTime attribute whose default value is a token
   * (`[%CurrentDateTime%]`, e.g. Email_Connector.EmailMessage.RetrieveDate). Mendix evaluates that
   * default when the object is created; a seed object has no creation moment, so it reads the
   * clock every expression sees. Undefined: such a default is an error, not a silent empty.
   */
  readonly clock: Date | undefined;

  constructor(domain: DomainModel, clock?: Date) {
    this.domain = domain;
    this.clock = clock;
  }

  /** The object with this id, or undefined. */
  abstract get(id: string): MirrorObject | undefined;

  /** Every object of `entity`, specializations included, in dataset order (objects created later after the seed's). */
  abstract all(entity: string): MirrorObject[];

  /** The object for an id, or throws naming the reference (a dangling reference is a data error). */
  require(id: string, from = "a reference"): MirrorObject {
    const o = this.get(id);
    if (!o) throw new UnresolvedError(`${from} points at ${id}, which is not in the sample data`);
    return o;
  }

  /** Domain info for an attribute of an object; throws UnresolvedError when the entity has none. */
  attributeInfo(obj: MirrorObject, name: string): AttributeInfo {
    const info = this.domain.attribute(obj.$entity, name);
    if (!info) throw new UnresolvedError(`${obj.$entity} has no attribute ${name}`);
    return info;
  }

  /** One attribute, typed as the client types it (Big, Date, boolean, string, undefined = empty). */
  value(obj: MirrorObject, name: string): Value {
    const info = this.attributeInfo(obj, name);
    if (!(name in obj) && info.kind === "DateTime") {
      const token = /^\[%(\w+)%\]$/.exec(info.defaultValue)?.[1];
      if (token) return tokenDefault(token, this.clock, `${obj.$id}.${name}`);
    }
    const raw = name in obj ? obj[name] : info.defaultValue === "" ? undefined : info.defaultValue;
    return typedValue(info, raw, `${obj.$id}.${name}`);
  }

  /**
   * Follows one association step from `obj`. The pairs of an association are stored on the owner:
   * on the `from` object (its key holds the `to` ids); for an owner-Both association ALSO on the
   * `to` object (its key holds the `from` ids). Either way both directions see every pair.
   * `isList`: a reference set is a list both ways; a Reference is single from the `from` side, a
   * list from the `to` side (many owners can point at one object) — except an owner-Both
   * Reference, which is one-to-one and single both ways.
   */
  follow(obj: MirrorObject, association: string): { objects: MirrorObject[]; isList: boolean } {
    const a = this.domain.association(association);
    if (!a) throw new UnresolvedError(`unknown association ${association}`);
    const both = a.owner === "Both";
    const ownIds = (o: MirrorObject): string[] => {
      const raw = o[association];
      return raw === undefined || raw === null ? [] : Array.isArray(raw) ? (raw as string[]) : [raw as string];
    };
    const pointingAt = (entity: string, id: string) => this.all(entity).filter((o) => ownIds(o).includes(id));
    const resolve = (ids: readonly string[]) => ids.map((id) => this.require(id, `${obj.$id}/${association}`));
    const unique = (objs: MirrorObject[]) => objs.filter((o, i) => objs.indexOf(o) === i);
    const isFrom = a.builtin || this.domain.isA(obj.$entity, a.from);
    const isTo = this.domain.isA(obj.$entity, a.to);
    // A self-association (from = to) is followed forward when the object stores it, else backward.
    if (isFrom && (association in obj || !isTo)) {
      const objects = unique([...resolve(ownIds(obj)), ...(both ? pointingAt(a.to, obj.$id) : [])]);
      return { objects, isList: a.type === "ReferenceSet" };
    }
    if (isTo) {
      const objects = unique([...pointingAt(a.from, obj.$id), ...(both ? resolve(ownIds(obj)) : [])]);
      return { objects, isList: a.type === "ReferenceSet" || !both };
    }
    throw new UnresolvedError(`association ${association} (${a.from} → ${a.to}) does not start at ${obj.$entity}`);
  }

  /**
   * Follows one association step from `obj` AGAINST its direction — XPath's `Assoc[reversed()]`:
   * the `from` objects whose stored pairs point at `obj` (and, owner-Both, the ids `obj` stores).
   * For a self-association that is the only way to ask for the owners rather than the targets.
   */
  followReversed(obj: MirrorObject, association: string): MirrorObject[] {
    const a = this.domain.association(association);
    if (!a) throw new UnresolvedError(`unknown association ${association}`);
    if (!this.domain.isA(obj.$entity, a.to)) throw new UnresolvedError(`association ${association} (${a.from} → ${a.to}) does not end at ${obj.$entity}, so it cannot be reversed from it`);
    const ownIds = (o: MirrorObject): string[] => {
      const raw = o[association];
      return raw === undefined || raw === null ? [] : Array.isArray(raw) ? (raw as string[]) : [raw as string];
    };
    const owners = this.all(a.from).filter((o) => ownIds(o).includes(obj.$id));
    const stored = a.owner === "Both" ? ownIds(obj).map((id) => this.require(id, `${obj.$id}/${association}`)) : [];
    return [...owners, ...stored].filter((o, i, all) => all.indexOf(o) === i);
  }
}

/** The seed: the dataset's objects, checked and frozen, sealed once built (see the header). */
export class DataStore extends ObjectView {
  private readonly byId = new Map<string, MirrorObject>();
  private readonly byEntity = new Map<string, MirrorObject[]>();
  private sealed = false;

  constructor(domain: DomainModel, objects: DatasetObjects = {}, clock?: Date) {
    super(domain, clock);
    for (const [entity, list] of Object.entries(objects)) {
      for (const raw of list) this.add({ ...raw, $entity: raw.$entity ?? entity });
    }
    this.sealed = true;
  }

  /** Adds one object while the store is being built. Unknown entities, attributes and associations are rejected. */
  private add(raw: RawObject): MirrorObject {
    if (this.sealed) throw new Error("the seed store is frozen: change objects through an ObjectSession (src/data/object-session.ts)");
    if (this.byId.has(raw.$id)) throw new Error(`sample object id ${raw.$id} is used twice`);
    const obj = checkedObject(this.domain, raw);
    this.byId.set(obj.$id, obj);
    const list = this.byEntity.get(obj.$entity) ?? [];
    list.push(obj);
    this.byEntity.set(obj.$entity, list);
    return obj;
  }

  get(id: string): MirrorObject | undefined {
    return this.byId.get(id);
  }

  all(entity: string): MirrorObject[] {
    const out: MirrorObject[] = [];
    for (const [e, list] of this.byEntity) if (this.domain.isA(e, entity)) out.push(...list);
    return out;
  }

  /** Every seed object, in dataset order (grouped by entity as `all` groups them). */
  objects(): MirrorObject[] {
    return [...this.byEntity.values()].flat();
  }
}

/** Converts a dataset value to the client's type for the attribute. */
export function typedValue(info: AttributeInfo, raw: unknown, where: string): Value {
  if (raw === undefined || raw === null) return undefined;
  switch (info.kind) {
    case "Integer":
    case "Long":
    case "AutoNumber":
    case "Decimal":
      if (typeof raw !== "number" && typeof raw !== "string") throw new Error(`${where}: ${JSON.stringify(raw)} is not a number`);
      if (raw === "") return undefined;
      return new Big(raw);
    case "Boolean":
      if (typeof raw === "boolean") return raw;
      if (raw === "true" || raw === "false") return raw === "true";
      throw new Error(`${where}: ${JSON.stringify(raw)} is not a boolean`);
    case "DateTime":
      if (raw === "") return undefined;
      if (typeof raw !== "string") throw new Error(`${where}: ${JSON.stringify(raw)} is not a date string`);
      return parseDate(raw);
    case "Enumeration": {
      if (raw === "") return undefined;
      const values = ENUMERATIONS[info.enumeration ?? ""];
      if (!values) throw new Error(`${where}: enumeration ${info.enumeration ?? "(none)"} is not in fixtures/data/enumerations.json, so ${JSON.stringify(raw)} cannot be checked`);
      if (typeof raw !== "string" || !values.some((v) => v.value === raw)) {
        throw new Error(`${where}: ${JSON.stringify(raw)} is not a value of ${info.enumeration} (${values.map((v) => v.value).join(", ")})`);
      }
      return raw;
    }
    case "Binary":
      return undefined;
    default:
      return String(raw);
  }
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** A Date as the dataset writes one without a zone: local wall-clock `yyyy-MM-ddTHH:mm:ss.SSS` (parseDate's inverse). */
export function localDateString(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/**
 * The dataset form of a typed value — typedValue's inverse, what an ObjectSession stores (so a
 * session object reads, serializes and checks exactly like a sample object). Empty (undefined) is
 * `""`, which typedValue reads back as empty for every type but String (where it is the empty
 * string, which the client shows the same way); a Boolean cannot be empty, as in Mendix. A number
 * is kept as its decimal string (no float rounding); an integer type refuses a fraction.
 */
export function rawValue(info: AttributeInfo, value: unknown, where: string): unknown {
  let raw: unknown;
  if (value === undefined || value === null || value === "") {
    if (info.kind === "Boolean") throw new Error(`${where}: a Boolean cannot be empty`);
    raw = "";
  } else {
    switch (info.kind) {
      case "Integer":
      case "Long":
      case "AutoNumber":
      case "Decimal": {
        const n = value instanceof Big ? value : typeof value === "number" || typeof value === "string" ? new Big(value) : undefined;
        if (!n) throw new Error(`${where}: ${JSON.stringify(value)} is not a number`);
        if (info.kind !== "Decimal" && !n.eq(n.round(0, Big.roundDown))) throw new Error(`${where}: ${n.toString()} is not a whole number`);
        raw = n.toString();
        break;
      }
      case "Boolean":
        if (typeof value !== "boolean") throw new Error(`${where}: ${JSON.stringify(value)} is not a boolean`);
        raw = value;
        break;
      case "DateTime":
        if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new Error(`${where}: ${String(value)} is not a date`);
        raw = localDateString(value);
        break;
      case "Binary":
        throw new Error(`${where}: a Binary attribute cannot be written`);
      default:
        if (typeof value !== "string") throw new Error(`${where}: ${JSON.stringify(value)} is not a string`);
        raw = value;
    }
  }
  typedValue(info, raw, where); // the same check a sample object gets (an enumeration value, …)
  return raw;
}
