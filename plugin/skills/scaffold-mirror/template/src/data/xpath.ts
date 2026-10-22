/**
 * A small XPath-constraint evaluator for list data sources (Pages$DatabaseSource,
 * CustomWidgets$CustomWidgetXPathSource) and, since M5 P4 step 1a, for a FLOW's database retrieve
 * (`Microflows$DatabaseRetrieveSource.XpathConstraint`) — so a sample list shows what the app would
 * list, e.g. the consultant dashboard's history gallery,
 * `[Main.Timesheet_Account = '[%CurrentUser%]' and StartDate != empty]`.
 *
 * Supported: one or more `[…]` (joined with `and`); `and`, `or`, `not(…)`, parentheses; comparisons
 * `= != < <= > >=` between a member path (`Attr`, `Module.Assoc`, `Module.Assoc/Module.Entity/Attr`,
 * or `id`) and a value (`'text'`, a number, `empty`, `true()`, `false()`, `'[%CurrentUser%]'`,
 * `'[%UserRole_<Name>%]'` (the sample data's own `System.UserRole` of that name),
 * `[%Token%]`, or a VARIABLE `$Name` — optionally with a path from it, `$Var/Module.Assoc`,
 * `$Var/Attr`); a bare path (exists); a bare `$Var` as a condition; `contains(Attr, 'x')`,
 * `starts-with(Attr, 'x')` and `ends-with(Attr, 'x')` (the last added for the starter, 2026-10-22),
 * whose second argument may also be a variable (`contains(Name, $Helper/Search)` — `Main.NDS_ProjectSearch`; an EMPTY search term matches every row, as
 * `like '%%'` does); and, since P6, a NESTED PREDICATE on a path step
 * (`Main.Assignment_Project/Main.Assignment[Main.Assignment_Account = $SelectedAccount and …]`),
 * which keeps only the objects that step reaches that satisfy it — existential, like the path
 * itself, so a Project with no matching Assignment drops out. `Main.DS_ProjectsForConsultant` and
 * `Main.DS_ProjectsForTab` (the HR dashboard's project comboboxes) are what needed it. Since
 * 2026-10-01 a step may also carry `[reversed()]`, which follows that association against its
 * direction — for a self-association, from the objects it points AT back to the objects that own
 * it: `[System.grantableRoles[reversed()]/System.UserRole/System.UserRoles = '[%CurrentUser%]']`
 * (Core.Account_New / Core.Account_Edit's role combo boxes) lists the roles one of the current
 * user's roles may grant.
 * STILL NOT supported, and REPORTED by `src/flows/read.ts` as an `XPathConstraint.error`: a
 * comparison of two members (`EndTime <= DueDate`), 2 constraints in the app, neither reachable from
 * a mirrored page. Anything
 * else throws `XPathUnsupportedError`, and the caller marks the data source or the retrieve
 * unresolved instead of guessing. Paths are existential, as in XPath: `A/E/Attr = x` holds when any
 * object reached has Attr = x — so a path that reaches no object satisfies no comparison, `!=`
 * included (only `= empty` holds).
 *
 * VARIABLES (M5 P4 step 1a; before it, only `$currentObject` lexed and 22 of the closure's 25 flow
 * constraints were refused with `unsupported character "$"`). A `$Name` value resolves through
 * `XPathContext.variable` — THE SEAM: a page source passes `src/data/runtime.ts`'s variable lookup
 * (the object in scope, an enclosing data container, a page parameter, `$currentUser`); a generated
 * flow passes its own scope, `(name) => scope[name]`, so `[Main.Timesheet_Account = $Account]` reads
 * the flow's `$Account`. An empty reference compares like `empty`. Three names are the evaluator's
 * own, and work with or without a lookup:
 *   - `$currentUser`   — `XPathContext.currentUser`, the same object the `[%CurrentUser%]` token gives;
 *   - `$currentSession`— the mirror's ONE session (`CURRENT_SESSION`), which belongs to that user;
 *   - `id`             — as a path step, the object itself, so `[id = $currentUser]` and
 *                        `[id != $Assignment]` compare object identity (Mendix reserves `id`, so no
 *                        attribute can be called that).
 * `System.Session_User` is a path step the mirror's domain model has no association for (there are
 * no `System.Session` objects in the sample data). It is resolved here instead: from an object it
 * reaches `CURRENT_SESSION` when that object IS the current user, and nothing otherwise — which
 * makes `Main.DS_ProjectsManaged`'s `[System.Session_User = $currentSession]` mean "the viewing
 * user's account", as it does in the app.
 */
import Big from "big.js";
import type { MirrorObject, ObjectView } from "./store.ts";
import type { Value } from "../expr/evaluate.ts";

export class XPathUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XPathUnsupportedError";
  }
}

/**
 * One step of a member path: a name, and — since P6 — an optional nested predicate that filters the
 * objects the step reaches (`Main.Assignment[Archived = false]`). `pred` is absent on every step of
 * a plain path, so a parse without predicates is unchanged.
 */
export interface XStep {
  name: string;
  pred?: XNode;
  /** `Assoc[reversed()]`: follow the association against its direction (see the header). */
  reversed?: boolean;
}

export type XNode =
  | { k: "and" | "or"; l: XNode; r: XNode }
  | { k: "not"; x: XNode }
  | { k: "cmp"; op: string; path: XStep[]; value: XValue }
  | { k: "exists"; path: XStep[] }
  | { k: "fn"; name: XFn; path: XStep[]; value: XValue }
  /** A bare `$Var` (or `$Var/path`) used as a condition: true when it is `true`, or a non-empty reference. */
  | { k: "test"; value: XValue }
  /** Two values compared, neither of them a member path (`$User = empty`). */
  | { k: "vcmp"; op: string; left: XValue; right: XValue }
  | { k: "const"; value: boolean };

/** The string functions a constraint may call on a member path. */
type XFn = "contains" | "starts-with" | "ends-with";

/** A parsed XPath constraint (the tree `matchesXPath` walks). Exported for `src/flows/read.ts`. */
export type XPathNode = XNode;

/** The path step that means "the object itself" (Mendix reserves `id` as an attribute name). */
export const ID_STEP = "id";

/** The association the mirror resolves as "the current session's user" (see the header). */
export const SESSION_USER = "System.Session_User";

/**
 * The mirror's ONE session, as an object `$currentSession` resolves to. It belongs to
 * `XPathContext.currentUser` — the account the viewing role signs in as (`src/data/session.ts`
 * chooses the role, `fixtures/data/sample.json` the account). Identity is all any constraint
 * compares, so it needs no members.
 */
export const CURRENT_SESSION: MirrorObject = Object.freeze({ $id: "$currentSession", $entity: "System.Session" });

type XValue =
  | { k: "string"; v: string }
  | { k: "number"; v: string }
  | { k: "empty" }
  | { k: "bool"; v: boolean }
  | { k: "token"; name: string }
  | { k: "var"; name: string; path: string[] };

export interface XPathContext {
  /** The view the constraint reads (a database-style read passes the committed view — src/data/read-policy.ts). */
  store: ObjectView;
  currentUser: MirrorObject | undefined;
  now: Date;
  /**
   * `$name` in a constraint: the object (or value) the scope gives it — a page's data-source scope
   * (`src/data/runtime.ts`) or a generated flow's variables (M5 P4). It may throw for a name it
   * does not know; `$currentUser` and `$currentSession` are then still resolved by the evaluator.
   * Absent: only those two resolve, and any other `$name` is unsupported.
   */
  variable?: (name: string) => Value;
  /** The session `$currentSession` resolves to. Default: `CURRENT_SESSION`. */
  currentSession?: MirrorObject;
}

interface Tok {
  t: "str" | "num" | "name" | "op" | "p" | "token" | "var" | "eof";
  v: string;
}

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "'" || c === '"') {
      const end = src.indexOf(c, i + 1);
      if (end < 0) throw new XPathUnsupportedError(`unterminated string in ${src}`);
      out.push({ t: "str", v: src.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (c === "[" && src[i + 1] === "%") {
      const end = src.indexOf("%]", i + 2);
      // Without the guard `end` is -1 and `i` jumps back to 1: an endless loop (Gate 3 R7).
      if (end < 0) throw new XPathUnsupportedError(`unterminated token [%…%] in ${src}`);
      out.push({ t: "token", v: src.slice(i + 2, end) });
      i = end + 2;
      continue;
    }
    if (c === "$") {
      // Any `$Name` (M5 P4 step 1a): `$currentObject` as before, plus a flow's own variables and
      // the evaluator's `$currentUser` / `$currentSession`. Resolved by `variableValue`.
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)/.exec(src.slice(i));
      if (!m) throw new XPathUnsupportedError(`"$" must be followed by a variable name in ${src}`);
      out.push({ t: "var", v: m[1]! });
      i += m[0].length;
      continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^[0-9]+(\.[0-9]+)?/.exec(src.slice(i))!;
      out.push({ t: "num", v: m[0] });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_.-]*/.exec(src.slice(i))!;
      out.push({ t: "name", v: m[0] });
      i += m[0].length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "!=" || two === "<=" || two === ">=") {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("=<>".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
      continue;
    }
    if ("[]()/,".includes(c)) {
      out.push({ t: "p", v: c });
      i++;
      continue;
    }
    throw new XPathUnsupportedError(`unsupported character ${JSON.stringify(c)} in ${src}`);
  }
  out.push({ t: "eof", v: "" });
  return out;
}

/** Parses an XPath constraint (`[…][…]`). Throws XPathUnsupportedError. */
export function parseXPath(src: string): XNode {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p]!;
  const next = () => toks[p++]!;
  const fail = (m: string): never => {
    throw new XPathUnsupportedError(`${m} in XPath ${src.replace(/\s+/g, " ").trim()}`);
  };
  const expectP = (v: string) => {
    const t = next();
    if (t.t !== "p" || t.v !== v) fail(`expected "${v}"`);
  };
  const isName = (t: Tok, v: string) => t.t === "name" && t.v === v;
  /**
   * A member path, each step optionally carrying a nested predicate (P6). A `[` is read as this
   * step's predicate only where one can be: inside a predicate, straight after the step. At the top
   * level (`[a][b]`) the enclosing `]` is read first, so the second `[` is still a second predicate.
   */
  const path = (): XStep[] => {
    const steps: XStep[] = [];
    const t = next();
    if (t.t !== "name") fail("expected a member path");
    steps.push({ name: t.v });
    for (;;) {
      // `[reversed()]` — a direction marker on the step, not a predicate.
      const at = (k: number, t: Tok["t"], v: string) => toks[p + k]?.t === t && toks[p + k]?.v === v;
      if (at(0, "p", "[") && at(1, "name", "reversed") && at(2, "p", "(") && at(3, "p", ")") && at(4, "p", "]")) {
        p += 5;
        steps[steps.length - 1]!.reversed = true;
        continue;
      }
      if (peek().t === "p" && peek().v === "[") {
        next();
        steps[steps.length - 1]!.pred = or();
        expectP("]");
        continue;
      }
      if (peek().t === "p" && peek().v === "/") {
        next();
        const s = next();
        if (s.t !== "name") fail("expected a path step");
        steps.push({ name: s.v });
        continue;
      }
      return steps;
    }
  };
  const value = (): XValue => {
    const t = next();
    if (t.t === "str") {
      const m = /^\[%(.+)%\]$/.exec(t.v);
      return m ? { k: "token", name: m[1]! } : { k: "string", v: t.v };
    }
    if (t.t === "num") return { k: "number", v: t.v };
    if (t.t === "token") return { k: "token", name: t.v };
    if (t.t === "var") {
      const steps: string[] = [];
      while (peek().t === "p" && peek().v === "/") {
        next();
        const s = next();
        if (s.t !== "name") fail("expected a path step after a variable");
        steps.push(s.v);
      }
      return { k: "var", name: t.v, path: steps };
    }
    if (isName(t, "empty")) return { k: "empty" };
    if (isName(t, "true") || isName(t, "false")) {
      // `true()` / `false()`, or bare `true` / `false` — the model writes both (Assignment_NewEdit.cbProject: `Archived = false`)
      if (peek().t === "p" && peek().v === "(") {
        expectP("(");
        expectP(")");
      }
      return { k: "bool", v: t.v === "true" };
    }
    return fail(`unsupported value ${JSON.stringify(t.v)}`);
  };
  const or = (): XNode => {
    let l = and();
    while (isName(peek(), "or")) {
      next();
      l = { k: "or", l, r: and() };
    }
    return l;
  };
  const and = (): XNode => {
    let l = unary();
    while (isName(peek(), "and")) {
      next();
      l = { k: "and", l, r: unary() };
    }
    return l;
  };
  const unary = (): XNode => {
    const t = peek();
    if (t.t === "p" && t.v === "(") {
      next();
      const x = or();
      expectP(")");
      return x;
    }
    if (isName(t, "not") && toks[p + 1]?.v === "(") {
      next();
      next();
      const x = or();
      expectP(")");
      return { k: "not", x };
    }
    if ((isName(t, "true") || isName(t, "false")) && toks[p + 1]?.v === "(") {
      next();
      expectP("(");
      expectP(")");
      return { k: "const", value: t.v === "true" };
    }
    if ((isName(t, "contains") || isName(t, "starts-with") || isName(t, "ends-with")) && toks[p + 1]?.v === "(") {
      next();
      expectP("(");
      const pth = path();
      expectP(",");
      // The second argument is a string in a page source and a `$Variable` in several flows
      // (Main.NDS_ProjectSearch, MxModelReflection.Find*) — both resolve to a string.
      const v = value();
      expectP(")");
      return { k: "fn", name: t.v as XFn, path: pth, value: v };
    }
    if (t.t === "var") {
      // A variable on the LEFT: either a condition of its own (`$IgnoreStartDateStart or …`) or a
      // comparison (`$User = empty`, `$WorkflowDefinition_Selected = empty`).
      const left = value();
      const o = peek();
      if (o.t === "op") {
        next();
        return { k: "vcmp", op: o.v, left, right: value() };
      }
      return { k: "test", value: left };
    }
    const pth = path();
    const o = peek();
    if (o.t === "op") {
      next();
      return { k: "cmp", op: o.v, path: pth, value: value() };
    }
    return { k: "exists", path: pth };
  };
  let tree: XNode | undefined;
  while (peek().t === "p" && peek().v === "[") {
    next();
    const x = or();
    expectP("]");
    tree = tree ? { k: "and", l: tree, r: x } : x;
  }
  if (peek().t !== "eof") fail(`unexpected ${JSON.stringify(peek().v)}`);
  return tree ?? { k: "const", value: true };
}

/** The values a path reaches from `obj`: attribute values, or objects when it ends at an association/entity. */
function reach(ctx: XPathContext, obj: MirrorObject, steps: readonly XStep[]): { values: Value[]; objects: MirrorObject[]; endsAtObject: boolean } {
  /** A step's nested predicate keeps only the objects it reached that satisfy it (P6). */
  const filtered = (objects: MirrorObject[], step: XStep): MirrorObject[] => (step.pred ? objects.filter((o) => matchesXPath(step.pred!, o, ctx)) : objects);
  // `[id = $Var]` / `[id != $Var]`: the object itself (M5 P4 step 1a).
  if (steps.length === 1 && steps[0]!.name === ID_STEP && !ctx.store.domain.attribute(obj.$entity, ID_STEP)) {
    return { values: [], objects: filtered([obj], steps[0]!), endsAtObject: true };
  }
  let objects: MirrorObject[] = [obj];
  let i = 0;
  while (i < steps.length) {
    const step = steps[i]!;
    const s = step.name;
    // `System.Session_User` — not in the mirror's domain model; the ONE session, and only from the
    // current user (see the header).
    if (s === SESSION_USER && !ctx.store.domain.association(s)) {
      const session = ctx.currentSession ?? CURRENT_SESSION;
      const user = ctx.currentUser;
      objects = filtered(user === undefined ? [] : objects.some((o) => o.$id === user.$id) ? [session] : [], step);
      i++;
      continue;
    }
    if (s.includes(".") && ctx.store.domain.association(s)) {
      objects = filtered(
        objects.flatMap((o) => (step.reversed ? ctx.store.followReversed(o, s) : ctx.store.follow(o, s).objects)),
        step,
      );
      i++;
      if (i < steps.length && ctx.store.domain.entity(steps[i]!.name)) {
        const e = steps[i]!;
        objects = filtered(
          objects.filter((o) => ctx.store.domain.isA(o.$entity, e.name)),
          e,
        );
        i++;
      }
      continue;
    }
    if (step.pred) throw new XPathUnsupportedError(`a nested predicate on ${s}, which is an attribute, not an association`);
    if (step.reversed) throw new XPathUnsupportedError(`[reversed()] on ${s}, which is an attribute, not an association`);
    if (i !== steps.length - 1) throw new XPathUnsupportedError(`path step ${s} is neither an association nor the last attribute`);
    return { values: objects.map((o) => ctx.store.value(o, s)), objects: [], endsAtObject: false };
  }
  return { values: [], objects, endsAtObject: true };
}

function tokenValue(ctx: XPathContext, name: string): Value | MirrorObject | undefined {
  const n = name.toLowerCase();
  if (n === "currentuser") return ctx.currentUser;
  if (n === "currentdatetime") return ctx.now;
  if (n === "beginofcurrentday") return new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate());
  // `[%UserRole_<Name>%]` — the id of a user role, which the client substitutes from security.
  // `[System.UserRoles = '[%UserRole_ProjectManager%]']` (Main.Project_NewEdit's manager combobox,
  // and the account retrieves of several flows) then compares against the sample data's own
  // System.UserRole objects. A role the dataset does not have is REPORTED, not treated as empty.
  const role = /^UserRole_(.+)$/.exec(name);
  if (role) {
    const wanted = role[1]!;
    const found = ctx.store.all("System.UserRole").find((o) => ctx.store.value(o, "Name") === wanted);
    if (!found) throw new XPathUnsupportedError(`token [%${name}%]: the sample data has no System.UserRole named ${wanted}`);
    return found;
  }
  throw new XPathUnsupportedError(`token [%${name}%] is not supported in XPath`);
}

/**
 * What `$name` names: the scope's value (`XPathContext.variable`, the seam a flow passes its own
 * variables through), else the evaluator's own `$currentUser` / `$currentSession`. A scope that
 * throws for a name it does not know still gets those two.
 */
function variableStart(ctx: XPathContext, name: string): Value {
  const builtin = (): Value => {
    if (name === "currentSession") return ctx.currentSession ?? CURRENT_SESSION;
    if (name === "currentUser") return ctx.currentUser;
    return undefined;
  };
  const isBuiltin = name === "currentSession" || name === "currentUser";
  if (name === "currentSession") return builtin(); // never a flow variable: Mendix reserves it
  if (!ctx.variable) {
    if (isBuiltin) return builtin();
    throw new XPathUnsupportedError(`variable $${name} in XPath (no variables in this context)`);
  }
  try {
    return ctx.variable(name);
  } catch (err) {
    if (isBuiltin) return builtin();
    throw err;
  }
}

/** A `$variable[/path]` value: the object it ends at (or undefined), or the attribute value it reads. */
function variableValue(ctx: XPathContext, v: { name: string; path: readonly string[] }): Value {
  const start = variableStart(ctx, v.name);
  if (v.path.length === 0 || start === undefined) return start;
  if (typeof start !== "object" || Array.isArray(start) || start instanceof Big || start instanceof Date) {
    throw new XPathUnsupportedError(`$${v.name} is not an object, so ${v.path.join("/")} cannot be read from it`);
  }
  const r = reach(
    ctx,
    start as MirrorObject,
    v.path.map((name) => ({ name })),
  );
  return r.endsAtObject ? r.objects[0] : r.values[0];
}

/** The value a right-hand term denotes: a literal, a token, or a variable (with an optional path). */
function valueOf(ctx: XPathContext, v: XValue): Value {
  switch (v.k) {
    case "empty":
      return undefined;
    case "bool":
      return v.v;
    case "number":
      return new Big(v.v);
    case "token":
      return tokenValue(ctx, v.name) as Value;
    case "var":
      return variableValue(ctx, v);
    default:
      return v.v;
  }
}

function compare(op: string, a: Value, b: Value): boolean {
  const norm = (x: Value): unknown => (x instanceof Big ? Number(x) : x instanceof Date ? x.getTime() : x);
  const x = norm(a);
  const y = norm(b);
  switch (op) {
    case "=":
      return (x ?? "") === (y ?? "");
    case "!=":
      return (x ?? "") !== (y ?? "");
    case "<":
      return x !== undefined && y !== undefined && (x as number) < (y as number);
    case "<=":
      return x !== undefined && y !== undefined && (x as number) <= (y as number);
    case ">":
      return x !== undefined && y !== undefined && (x as number) > (y as number);
    case ">=":
      return x !== undefined && y !== undefined && (x as number) >= (y as number);
    default:
      throw new XPathUnsupportedError(`operator ${op}`);
  }
}

/** True when `obj` satisfies the constraint. Throws XPathUnsupportedError. */
export function matchesXPath(node: XNode, obj: MirrorObject, ctx: XPathContext): boolean {
  switch (node.k) {
    case "const":
      return node.value;
    case "and":
      return matchesXPath(node.l, obj, ctx) && matchesXPath(node.r, obj, ctx);
    case "or":
      return matchesXPath(node.l, obj, ctx) || matchesXPath(node.r, obj, ctx);
    case "not":
      return !matchesXPath(node.x, obj, ctx);
    case "exists": {
      const r = reach(ctx, obj, node.path);
      return r.endsAtObject ? r.objects.length > 0 : r.values.some((v) => v !== undefined);
    }
    case "test": {
      // A bare `$Var` as a condition: a Boolean is itself; a reference is "not empty".
      const v = valueOf(ctx, node.value);
      return v === true || (v !== undefined && v !== false && typeof v === "object");
    }
    case "vcmp": {
      // Two values, no member path: objects compare by identity, everything else by value.
      const idOrValue = (v: Value): Value => (v !== undefined && typeof v === "object" && !Array.isArray(v) && "$id" in v ? (v as MirrorObject).$id : v);
      return compare(node.op, idOrValue(valueOf(ctx, node.left)), idOrValue(valueOf(ctx, node.right)));
    }
    case "fn": {
      const r = reach(ctx, obj, node.path);
      const arg = valueOf(ctx, node.value);
      if (arg !== undefined && typeof arg !== "string") throw new XPathUnsupportedError(`${node.name} needs a string, not ${typeof arg}`);
      // An EMPTY search term matches every row the path reaches (P6). Mendix compiles
      // `contains(a, b)` to `a like '%b%'`, so an empty `b` is `like '%%'`, which every value
      // satisfies — and the app's own search flows depend on it: `Main.NDS_ConsultantSearch`'s
      // `[contains(FullName, $Helper/ConsultantSearch) or FullName = '']` is how the Titan Manager
      // dashboard lists every consultant before anything is typed. (An empty string reads as
      // `undefined` in the store, which is the same thing.) A path that reaches NO object still
      // matches nothing, as every other comparison here does.
      const needle = (arg ?? "").toLowerCase();
      if (needle === "") return r.values.length > 0;
      const hit = (v: string): boolean => (node.name === "contains" ? v.includes(needle) : node.name === "starts-with" ? v.startsWith(needle) : v.endsWith(needle));
      return r.values.some((v) => typeof v === "string" && hit(v.toLowerCase()));
    }
    case "cmp": {
      const r = reach(ctx, obj, node.path);
      if (r.endsAtObject) {
        const target =
          node.value.k === "token"
            ? tokenValue(ctx, node.value.name)
            : node.value.k === "string"
              ? ctx.store.get(node.value.v)
              : node.value.k === "var"
                ? variableValue(ctx, node.value)
                : undefined;
        // `empty` — or a variable whose reference is empty, which compares the same way
        if (node.value.k === "empty" || (node.value.k === "var" && target === undefined)) {
          return node.op === "=" ? r.objects.length === 0 : r.objects.length > 0;
        }
        // By id: the two sides may come from different views of the same session (committed / working).
        const targetId = target !== undefined && typeof target === "object" && "$id" in target ? (target as MirrorObject).$id : undefined;
        const hit = targetId !== undefined && r.objects.some((o) => o.$id === targetId);
        if (node.op === "=") return hit;
        if (node.op === "!=") return !hit;
        throw new XPathUnsupportedError(`operator ${node.op} on an association`);
      }
      const v = node.value;
      const right: Value = valueOf(ctx, v);
      // A path through an association that reaches NO object: no object satisfies a comparison — the
      // comparison is existential (Mendix docs, XPath not(): "`[Sales.Customer_Order/Sales.Order/
      // TotalPrice <= 30000]` returns only customers with at least one order … excluding those with no
      // orders"; only `not(…)` includes them). So `!=` does not match either (Gate 3 R6). `= empty`
      // keeps matching and `!= empty` keeps not matching, as before: the docs do not say how a
      // comparison with `empty` treats a path that reaches nothing (unverified).
      if (r.values.length === 0) return v.k === "empty" && node.op === "=";
      return r.values.some((x) => compare(node.op, x, typeof right === "string" && x instanceof Big ? new Big(right) : right));
    }
  }
}
