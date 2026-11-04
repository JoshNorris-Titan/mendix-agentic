/**
 * WHAT A GENERATED FLOW CAN DO (M5 plan P4 step 2, D7). `src/flows/generated/**` is TypeScript
 * generated from the model, and `FlowRuntime` — always bound to `f` in the generated code — is its
 * WHOLE surface: the D6 session (src/data/object-session.ts), the one database-read seam
 * (src/data/read-policy.ts), XPath with the flow's own variables (src/data/xpath.ts), the flow
 * registry for a sub-flow call (./registry.ts) and the client-effect log (./effects.ts).
 *
 * THE EXPRESSION HELPERS ARE THE EVALUATOR. `f.eq`, `f.plus`, `f.fn.<name>` and the rest call the
 * SAME `FUNCTIONS` table `evaluateTree` runs (src/expr/evaluate.ts), and `f.get` resolves a path
 * through the same `variable` node the evaluator resolves. So generated code and a page's compiled
 * expression cannot disagree about Mendix semantics — Big arithmetic, empty handling, the project's
 * old string behaviour — because there is one implementation of each.
 *
 * AN OBJECT HANDLE NEVER GOES STALE. The session's objects are immutable: a change makes a NEW
 * frozen object, so a variable holding the old one would read old values. Every helper here
 * re-reads its object out of the session's CURRENT working view by `$id` first, so generated code
 * can keep a `const` and still see what it just changed — the way a Mendix variable does.
 *
 * WHAT IT DOES NOT DO, each loudly:
 *   - `showPage` RECORDS the client effect, and reports a marker only where nothing navigates
 *     (src/data/navigation.ts — a test, `seed`, a bare render). In the page document it opens the
 *     page, with the objects the flow passed;
 *   - `logMessage` writes to the app's SERVER log, which the mirror does not have: it is a no-op,
 *     named here so nobody looks for it;
 *   - `constant` reads the build's default value (src/data/constants.ts), which is the MODEL's
 *     default and not a deployed environment's override; an unknown name still throws;
 *   - anything the generator would not print never reaches here at all — it refuses, and the flow
 *     stays a sample binding or a loud stub (src/flows/codegen/emit.ts).
 */
import Big from "big.js";
import { systemText } from "../components/systemTexts.ts";
import enumerationsJson from "../../fixtures/data/enumerations.json";
// Planned enumerations (a design's new option lists, Gate 2) until the model has them. Project content,
// never written by generate or an upgrade; the suite ships it as `{ "enumerations": {} }`.
import proposedEnumerationsJson from "../../fixtures/data/enumerations.proposed.json";
import { constantValue } from "../data/constants.ts";
import { appDomain } from "../data/domain.ts";
import { currentNavigator } from "../data/navigation.ts";
import { databaseRetrieve, DATABASE_READ_POLICY } from "../data/read-policy.ts";
import { isMirrorObject, type MirrorObject, type ObjectView } from "../data/store.ts";
import { matchesXPath, parseXPath } from "../data/xpath.ts";
import { EN_US } from "../expr/format.ts";
import { evaluateTree, FUNCTIONS, UnresolvedError, type EvalHost, type Value } from "../expr/evaluate.ts";
import type { MessageType } from "./effects.ts";
import type { Flow, FlowArgs, FlowContext } from "./registry.ts";

export type { Value };

type EnumTable = { enumerations: Record<string, Array<{ value: string; caption: string }>> };
/** The model's enumerations, with the planned ones over them (a planned value list replaces the model's). */
const ENUMERATIONS = { ...(enumerationsJson as EnumTable).enumerations, ...(proposedEnumerationsJson as EnumTable).enumerations };

/** A flow generated from the model: a `Flow` that always declares its signature. */
export interface GeneratedFlow extends Flow {
  readonly parameters: readonly { readonly name: string; readonly entity?: string }[];
}

/** The model's expression functions, by name (`f.fn.toString(x)`). */
export interface ModelFunctions {
  /** Declared so `f.fn.toString(…)` is not `Object.prototype.toString`. */
  toString(...args: Value[]): Value;
  /** Declared for the same reason as `toString`. */
  valueOf(...args: Value[]): Value;
  [name: string]: (...args: Value[]) => Value;
}

/** How a create / change commits, as the model spells it. */
export interface CommitOption {
  commit: "Yes" | "YesWithoutEvents" | string;
}

export interface RetrieveOptions {
  /** The model's XPath constraint, verbatim. */
  xpath?: string;
  /** The flow's own variables the constraint reads (`[Shop.Order_Customer = $Customer]`). */
  variables?: Readonly<Record<string, Value>>;
  /** `[[qualified attribute, "Ascending" | "Descending"], …]`. */
  sort?: ReadonlyArray<readonly [string, string]>;
}

/**
 * How many times one `while` loop may test its condition before `f.loopGuard` gives up. The app's
 * own loops are bounded by data (a loop that walks back one week at a time runs as many times as a
 * lookback constant such as `@Shop.CONST_LookbackWeeks` says); this is only the stop that keeps a condition the
 * mock store never satisfies from hanging the page.
 */
export const LOOP_CEILING = 10_000;

const asList = (v: Value): MirrorObject[] => (Array.isArray(v) ? v.filter(isMirrorObject) : isMirrorObject(v) ? [v] : []);
const isBig = (v: unknown): v is Big => v instanceof Big;

/** What a generated flow calls. One instance per flow run (`flowRuntime(ctx, name)`). */
export interface FlowRuntime {
  // ------------------------------------------------------------------ expressions
  /** The model's `empty`. */
  readonly empty: undefined;
  /** The model's expression functions (src/expr/evaluate.ts → FUNCTIONS). */
  readonly fn: ModelFunctions;
  /** A numeric literal, exactly as the model wrote it. */
  n(digits: string): Big;
  /** `$Var/a/b` — one attribute or association path, resolved as the evaluator resolves it. */
  get(object: Value, path: string): Value;
  /** `[%CurrentDateTime%]`, `[%BeginOfCurrentWeek%]`, `[%CurrentUser%]`, … */
  token(name: string): Value;
  /** `@Module.Constant` — the build's default value; an unknown name throws, never guesses. */
  constant(name: string): Value;
  /** `Shop.ENUM_OrderStatus.Draft` → `"Draft"`. */
  enumValue(qualified: string): string;
  eq(a: Value, b: Value): Value;
  ne(a: Value, b: Value): Value;
  lt(a: Value, b: Value): Value;
  le(a: Value, b: Value): Value;
  gt(a: Value, b: Value): Value;
  ge(a: Value, b: Value): Value;
  plus(a: Value, b: Value): Value;
  minus(a: Value, b: Value): Value;
  times(a: Value, b: Value): Value;
  div(a: Value, b: Value): Value;
  divide(a: Value, b: Value): Value;
  mod(a: Value, b: Value): Value;
  not(a: Value): Value;
  neg(a: Value): Value;
  /** `x = empty`. */
  isEmpty(a: Value): boolean;
  /** `x != empty`. */
  notEmpty(a: Value): boolean;
  /** An inheritance split's case. */
  isA(object: Value, entity: string): boolean;

  // ------------------------------------------------------------------ the flow's own data
  /** One parameter, by the model's name. */
  param(args: FlowArgs, name: string): Value;
  /** *Retrieve from database*, one object (the model's "First" range). */
  retrieveFirst(entity: string, options?: RetrieveOptions): MirrorObject | undefined;
  /** *Retrieve from database*, a list. */
  retrieveList(entity: string, options?: RetrieveOptions): MirrorObject[];
  /** *Retrieve by association*, a list. */
  followList(object: Value, association: string, entity: string): MirrorObject[];
  /** *Retrieve by association*, one object. */
  followObject(object: Value, association: string, entity: string): MirrorObject | undefined;
  /** *Create object*, with its members. */
  create(entity: string, members: Readonly<Record<string, Value>>, options?: CommitOption): MirrorObject;
  /** *Change object*. */
  change(object: Value, members: Readonly<Record<string, Value>>, options?: CommitOption): MirrorObject;
  /** *Commit*. */
  commit(object: Value, options?: { withEvents: boolean }): void;
  /**
   * *Rollback object* — drops the object's uncommitted changes, as the activity does. A NEW object
   * (never committed) is gone afterwards, which is also what Mendix does.
   */
  rollback(object: Value): void;
  /** *Delete*. */
  delete(object: Value): void;

  // ------------------------------------------------------------------ lists
  /** *Create list* — an empty list of `entity`. */
  newList(entity: string): MirrorObject[];
  addToList(list: Value, value: Value): MirrorObject[];
  removeFromList(list: Value, value: Value): MirrorObject[];
  /** *Change list* → Set. */
  asList(value: Value): MirrorObject[];
  sortList(list: Value, sort: ReadonlyArray<readonly [string, string]>): MirrorObject[];
  /** *Filter* by an attribute or association compared with a value. */
  filterList(list: Value, member: string, value: Value): MirrorObject[];
  /** *Find* by an attribute or association. */
  findInList(list: Value, member: string, value: Value): MirrorObject | undefined;
  /** *Filter by expression* — the expression over each item. */
  filterListBy(list: Value, keep: (item: MirrorObject) => Value): MirrorObject[];
  /** *Find by expression*. */
  findInListBy(list: Value, keep: (item: MirrorObject) => Value): MirrorObject | undefined;
  listContains(list: Value, other: Value): boolean;
  listSubtract(list: Value, other: Value): MirrorObject[];
  listHead(list: Value): MirrorObject | undefined;
  count(list: Value): Big;
  sum(list: Value, over: string | ((item: MirrorObject) => Value)): Big;
  average(list: Value, over: string | ((item: MirrorObject) => Value)): Value;
  minimum(list: Value, over: string | ((item: MirrorObject) => Value)): Value;
  maximum(list: Value, over: string | ((item: MirrorObject) => Value)): Value;

  // ------------------------------------------------------------------ calls and the client
  /** A sub-flow, through the registry (D7): an override, a generated flow, a binding, or a loud stub. */
  call(flow: string, args: Readonly<Record<string, Value>>): Value;
  /** The objects of a list value — what a loop iterates. */
  items(list: Value): MirrorObject[];
  /**
   * One test of a `while` loop's condition (P6). Returns whether the loop runs again, and throws
   * once THIS loop has run `LOOP_CEILING` times: the mirror renders synchronously, so a condition
   * the mock store never makes false would hang the page instead of showing a marker.
   */
  loopGuard(where: string, condition: Value): boolean;
  showMessage(type: string, text: string): void;
  /** The app's SERVER log, which the mirror does not have — a no-op, named so nobody looks for it. */
  logMessage(level: string, text: string): void;
  validationFeedback(object: Value, member: string, text: string): void;
  /** RECORDED always; reported as a marker only where nothing navigates (src/data/navigation.ts). */
  showPage(page: string, args: Readonly<Record<string, Value>>): void;
  closePage(): void;
  /** A message template's `{1}`-indexed parameters. */
  template(text: string, parameters: readonly Value[]): string;
  /** No case of a multi-way split matched — the model's own error, made loud. */
  noCase(split: string, value: Value): never;
}

/** The runtime one generated flow run gets. */
export function flowRuntime(ctx: FlowContext, flowName: string): FlowRuntime {
  const domain = appDomain();
  /** How often each `while` loop of this call has tested its condition (`loopGuard`). */
  const loops = new Map<string, number>();
  const session = ctx.session;
  const view = (): ObjectView => session.working();
  /** The object as the session holds it NOW (a handle never goes stale — see the header). */
  const current = (v: Value, what: string): MirrorObject => {
    if (!isMirrorObject(v)) throw new UnresolvedError(`${flowName}: ${what} is not an object`);
    return view().get(v.$id) ?? v;
  };
  const currentMaybe = (v: Value): Value => (isMirrorObject(v) ? (view().get(v.$id) ?? v) : v);
  const objects = (v: Value): MirrorObject[] => asList(v).map((o) => view().get(o.$id) ?? o);

  const host: EvalHost = {
    variable: (name) => {
      throw new UnresolvedError(`${flowName}: $${name} reached the evaluator (a generated flow resolves its own variables)`);
    },
    attribute: (obj, name) => {
      if (!isMirrorObject(obj)) throw new UnresolvedError(`${flowName}: cannot read ${name} from a non-object`);
      if (name.includes(".") && domain.association(name)) {
        const r = view().follow(obj, name);
        return r.isList ? r.objects : r.objects[0];
      }
      return view().value(obj, memberName(obj.$entity, name));
    },
    follow: (obj, association) => {
      if (!isMirrorObject(obj)) throw new UnresolvedError(`${flowName}: cannot follow ${association} from a non-object`);
      return view().follow(obj, association);
    },
    isA: (obj, entity) => isMirrorObject(obj) && domain.isA(obj.$entity, entity),
    currentUser: () => ctx.user,
    // `@Module.Constant` — the build's own default value (src/data/constants.ts). P6 widened the
    // flow scope past the closure §3i measured, and three flows read one; the plan's P4 step 6 asked
    // for exactly this table. An unknown name still throws.
    constant: (name) => constantValue(name, undefined),
    hasSomeRole: (roles) => roles.includes(ctx.role),
    enumerationCaption: (enumeration, value) => {
      const values = ENUMERATIONS[enumeration];
      if (!values) throw new UnresolvedError(`enumeration ${enumeration} is not in fixtures/data/enumerations.json or enumerations.proposed.json`);
      return values.find((v) => v.value === value)?.caption ?? value;
    },
    isNew: (obj) => isMirrorObject(obj) && obj.$new === true,
    systemText,
    now: () => ctx.now,
    locale: EN_US,
  };

  /** A member as the session names it: an association keeps its qualified name, an attribute is short. */
  function memberName(entity: string, member: string): string {
    if (domain.association(member)) return member;
    const short = member.slice(member.lastIndexOf(".") + 1);
    return domain.attribute(entity, short) ? short : member;
  }

  const call = (name: string, args: Value[]): Value => {
    const fn = FUNCTIONS[name];
    if (!fn) throw new UnresolvedError(`${flowName}: unknown expression function ${name}()`);
    return fn(host, args);
  };

  const fn = Object.create(null) as ModelFunctions;
  for (const name of Object.keys(FUNCTIONS)) fn[name] = (...args: Value[]) => call(name, args);

  /** One sort key's value on an object. */
  const sortValue = (o: MirrorObject, attribute: string): Value => {
    const short = memberName(o.$entity, attribute);
    return domain.attribute(o.$entity, short) ? view().value(o, short) : undefined;
  };
  const compare = (a: Value, b: Value): number => {
    if (a === undefined && b === undefined) return 0;
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    if (isBig(a) && isBig(b)) return a.cmp(b);
    if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  };
  const sorted = (list: MirrorObject[], sort: ReadonlyArray<readonly [string, string]>): MirrorObject[] =>
    [...list].sort((a, b) => {
      for (const [attribute, order] of sort) {
        const c = compare(sortValue(a, attribute), sortValue(b, attribute));
        if (c !== 0) return order === "Descending" ? -c : c;
      }
      return 0;
    });

  const retrieve = (entity: string, options: RetrieveOptions | undefined): MirrorObject[] => {
    const tree = options?.xpath?.trim() ? parseXPath(options.xpath) : undefined;
    const variables = options?.variables ?? {};
    return databaseRetrieve(
      session,
      {
        entity,
        ...(tree
          ? {
              where: (o: MirrorObject, v: ObjectView) =>
                matchesXPath(tree, o, {
                  store: v,
                  currentUser: ctx.user,
                  now: ctx.now,
                  variable: (name) => {
                    if (!Object.prototype.hasOwnProperty.call(variables, name)) throw new UnresolvedError(`${flowName}: the XPath constraint reads $${name}, which was not passed to the retrieve`);
                    return variables[name];
                  },
                }),
            }
          : {}),
        ...(options?.sort?.length ? { sort: (list: readonly MirrorObject[]) => sorted([...list], options.sort!) } : {}),
      },
      ctx.databaseReadPolicy ?? DATABASE_READ_POLICY,
    );
  };

  const aggregate = (name: string, list: Value, over: string | ((item: MirrorObject) => Value)): Value[] =>
    objects(list).map((o) => (typeof over === "function" ? over(o) : view().value(o, memberName(o.$entity, over))));

  const numbers = (values: Value[], what: string): Big[] =>
    values.map((v) => {
      if (v === undefined) return new Big(0);
      if (!isBig(v)) throw new UnresolvedError(`${flowName}: ${what} over a value that is not a number`);
      return v;
    });

  const setMembers = (o: MirrorObject, members: Readonly<Record<string, Value>>): MirrorObject => {
    let target = o;
    for (const [member, value] of Object.entries(members)) {
      target = session.set(target.$id, memberName(target.$entity, member), value as never);
    }
    return target;
  };
  const commitObjects = (list: MirrorObject[], withEvents: boolean): void => {
    void withEvents; // the mirror runs no before/after-commit event handlers (DIVERGENCES F3)
    session.commit(list.map((o) => o.$id));
  };

  const f: FlowRuntime = {
    empty: undefined,
    fn,
    n: (digits) => new Big(digits),
    get: (object, path) => evaluateTree({ type: "variable", variable: "$", path }, { ...host, variable: () => currentMaybe(object) }),
    token: (name) => evaluateTree({ type: "token", name: name.charAt(0).toLowerCase() + name.slice(1) }, host),
    constant: (name) => host.constant(name),
    enumValue: (qualified) => qualified.slice(qualified.lastIndexOf(".") + 1),
    eq: (a, b) => call("=", [a, b]),
    ne: (a, b) => call("!=", [a, b]),
    lt: (a, b) => call("<", [a, b]),
    le: (a, b) => call("<=", [a, b]),
    gt: (a, b) => call(">", [a, b]),
    ge: (a, b) => call(">=", [a, b]),
    plus: (a, b) => call("+", [a, b]),
    minus: (a, b) => call("-", [a, b]),
    times: (a, b) => call("*", [a, b]),
    div: (a, b) => call("div", [a, b]),
    divide: (a, b) => call(":", [a, b]),
    mod: (a, b) => call("mod", [a, b]),
    not: (a) => call("not", [a]),
    neg: (a) => call("-", [a]),
    isEmpty: (a) => call("=", [a, undefined]) === true,
    notEmpty: (a) => call("!=", [a, undefined]) === true,
    isA: (object, entity) => host.isA(object as object, entity),

    param: (args, name) => currentMaybe(Object.prototype.hasOwnProperty.call(args, name) ? args[name] : undefined),
    retrieveFirst: (entity, options) => retrieve(entity, options)[0],
    retrieveList: (entity, options) => retrieve(entity, options),
    // *Retrieve by association* from an EMPTY object is an empty result, not an error: the model's
    // Retrieve activity yields nothing where an EXPRESSION over an empty variable throws (which the
    // evaluator still does). It is what makes a page render for a role with no account — a guest —
    // instead of every flow below it failing. ASSUMED, not measured against the runtime (DIVERGENCES F8).
    followList: (object, association, entity) =>
      isMirrorObject(object) ? view().follow(current(object, `the start of ${association}`), association).objects.filter((o) => domain.isA(o.$entity, entity)) : [],
    followObject: (object, association, entity) => f.followList(object, association, entity)[0],
    create: (entity, members, options) => {
      const created = session.create(entity, {});
      const o = setMembers(created, members);
      if (options) commitObjects([o], options.commit !== "YesWithoutEvents");
      return view().get(o.$id) ?? o;
    },
    change: (object, members, options) => {
      const o = setMembers(current(object, "the object to change"), members);
      if (options) commitObjects([o], options.commit !== "YesWithoutEvents");
      return view().get(o.$id) ?? o;
    },
    commit: (object, options) => commitObjects(objects(object), options?.withEvents !== false),
    rollback: (object) => {
      const list = objects(object);
      if (list.length > 0) session.rollback(list.map((o) => o.$id));
    },
    delete: (object) => {
      for (const o of objects(object)) session.delete(o.$id);
    },

    newList: () => [],
    addToList: (list, value) => [...objects(list), ...objects(value)].filter((o, i, all) => all.indexOf(o) === i),
    removeFromList: (list, value) => {
      const drop = new Set(objects(value).map((o) => o.$id));
      return objects(list).filter((o) => !drop.has(o.$id));
    },
    asList: (value) => objects(value),
    sortList: (list, sort) => sorted(objects(list), sort),
    filterList: (list, member, value) => objects(list).filter((o) => memberEquals(o, member, value)),
    findInList: (list, member, value) => objects(list).find((o) => memberEquals(o, member, value)),
    filterListBy: (list, keep) => objects(list).filter((o) => keep(o) === true),
    findInListBy: (list, keep) => objects(list).find((o) => keep(o) === true),
    listContains: (list, other) => {
      const have = new Set(objects(list).map((o) => o.$id));
      const want = objects(other);
      return want.length > 0 && want.every((o) => have.has(o.$id));
    },
    listSubtract: (list, other) => {
      const drop = new Set(objects(other).map((o) => o.$id));
      return objects(list).filter((o) => !drop.has(o.$id));
    },
    listHead: (list) => objects(list)[0],
    count: (list) => new Big(objects(list).length),
    sum: (list, over) => numbers(aggregate("sum", list, over), "Sum").reduce((a, b) => a.plus(b), new Big(0)),
    average: (list, over) => {
      const values = numbers(aggregate("average", list, over), "Average");
      return values.length === 0 ? undefined : values.reduce((a, b) => a.plus(b), new Big(0)).div(values.length);
    },
    minimum: (list, over) => aggregate("minimum", list, over).reduce<Value>((a, b) => (a === undefined || compare(b, a) < 0 ? b : a), undefined),
    maximum: (list, over) => aggregate("maximum", list, over).reduce<Value>((a, b) => (a === undefined || compare(b, a) > 0 ? b : a), undefined),

    call: (flow, args) => ctx.flows.call(flow, args, ctx) ?? undefined,
    items: (list) => objects(list),
    loopGuard: (where, condition) => {
      const n = (loops.get(where) ?? 0) + 1;
      loops.set(where, n);
      if (n > LOOP_CEILING) throw new UnresolvedError(`${where}: the loop ran ${LOOP_CEILING} times without its condition going false — it did not finish`);
      return condition === true;
    },
    showMessage: (type, text) => ctx.effects.showMessage(type.toLowerCase() as MessageType, text),
    logMessage: () => undefined,
    validationFeedback: (object, member, text) => {
      const o = current(object, "the object validation feedback is about");
      ctx.effects.validationFeedback(o, memberName(o.$entity, member), text);
    },
    showPage: (page, args) => {
      const objectArgs = Object.fromEntries(Object.entries(args).map(([k, v]) => [k, isMirrorObject(v) ? v : null]));
      ctx.effects.showPage(page, objectArgs);
      // The effect is recorded either way; it is only REPORTED as a marker where nothing acts on it.
      // In the page document a navigator does (src/data/navigation.ts) and the flow really does open
      // the page, with the objects it passed.
      if (!currentNavigator()) ctx.report?.(`${flowName} opens page ${page} — recorded as a client effect; nothing in this document navigates`);
    },
    closePage: () => ctx.effects.closePage(),
    template: (text, parameters) => text.replace(/\{(\d+)\}/g, (whole, index: string) => {
      const v = parameters[Number(index) - 1];
      if (v === undefined) return whole;
      const s = call("toString", [v]);
      return typeof s === "string" ? s : String(s);
    }),
    noCase: (split, value) => {
      throw new UnresolvedError(`${flowName}: no case of "${split}" matches ${value === undefined ? "empty" : String(value)}`);
    },
  };

  /** A Filter / Find by an attribute (compared) or an association (does it point at the object). */
  function memberEquals(o: MirrorObject, member: string, value: Value): boolean {
    if (domain.association(member)) {
      const targets = view().follow(o, member).objects;
      return asList(value).every((t) => targets.some((x) => x.$id === t.$id)) && asList(value).length > 0;
    }
    return call("=", [view().value(o, memberName(o.$entity, member)), value]) === true;
  }

  return f;
}
