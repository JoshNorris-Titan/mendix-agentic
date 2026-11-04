/**
 * THE EMITTER (M5 plan P4 step 2) — a `FlowIR` (src/flows/read.ts) plus the structured program
 * (./structure.ts) printed as READABLE TypeScript: real control flow, the model's own variable
 * names, its expressions as TypeScript (./expression.ts), and a comment trail back to the activity
 * each statement came from.
 *
 * WHAT THE OUTPUT LOOKS LIKE. One file per flow, `generated/<Module>/<Name>.ts`, exporting one
 * `GeneratedFlow`. Every statement calls `src/flows/runtime.ts`'s `FlowRuntime` (`f`), which is the
 * whole surface a generated flow has: the D6 session, the database-read seam, the flow registry for
 * a sub-flow call, and the client-effect log. A person editing behaviour edits these files.
 *
 * THE CONVENTIONS, so a reviewer can read them off once:
 *   - a parameter the body never reads is not declared (the signature is in `parameters` and in the
 *     header comment); an activity result the body never reads is declared as `_Name`, because the
 *     model binds a name there and dropping it would hide that;
 *   - `let` where the model changes the variable, `const` where it does not; a variable a branch or
 *     a loop binds and something after it reads is HOISTED to the top of the flow, because Mendix
 *     variables are flow-scoped and TypeScript's are block-scoped;
 *   - an object variable is never re-read into a new name after a change: `f` always reads an
 *     object's CURRENT version out of the session, so a handle cannot go stale;
 *   - a non-boolean split (an enumeration split, an inheritance split) prints as an if / else-if
 *     chain over one `const` holding the subject, never a `switch` — so a `break` inside it is
 *     always the model's own Break, never a switch break;
 *   - a Cast object inside an inheritance split's branch is a new name for the split's subject;
 *   - a disabled activity prints as a comment, since it does nothing in the app either.
 *
 * REFUSALS. Anything with no printing rule throws `CodegenRefusal` and the flow is NOT generated:
 * a Java or JavaScript action (asynchronous — D7 keeps flows synchronous), a custom retrieve range,
 * a Cast object outside an inheritance split's branch, a change item that is not a Set, an XPath
 * constraint `src/data/xpath.ts` refuses, a message with no text. A refused flow stays a sample binding or a loud stub; nothing is half-generated.
 */
import type { ChangeItem, FlowAction, FlowExpression, FlowIR, FlowNode, ParamMapping, Sorting, TextTemplate } from "../read.ts";
import { CodegenRefusal, printExpression, type ExprScope } from "./expression.ts";
import { structureBody, type Step } from "./structure.ts";

/** A statement of the emitted program, before printing (usage and hoisting are decided on this tree). */
type Out =
  | { k: "comment"; text: string }
  | { k: "decl"; name: string; mutable: boolean; init?: string; note?: string }
  | { k: "code"; text: string; note?: string }
  | { k: "return"; value?: string }
  | { k: "break" }
  | { k: "continue" }
  | { k: "if"; branches: Array<{ cond: string; body: Out[] }>; otherwise?: Out[]; note?: string }
  | { k: "for"; item: string; list: string; body: Out[]; note?: string }
  | { k: "while"; guard: string; cond: string; body: Out[]; note?: string };

/** Reserved in the generated file: the runtime, the two `run` parameters, and TypeScript's own words. */
const RESERVED = new Set([
  "f",
  "args",
  "ctx",
  "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally",
  "for", "function", "if", "import", "in", "instanceof", "new", "null", "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void",
  "while", "with", "as", "implements", "interface", "let", "package", "private", "protected", "public", "static", "yield", "await", "undefined", "NaN",
]);

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The identifier a model variable gets, and why it differs when it does. */
class Names implements ExprScope {
  private readonly map = new Map<string, string>();
  readonly renamed: string[] = [];
  /** The lambda parameter in scope for `$currentObject` (a filter or an aggregate expression). */
  currentObject: string | undefined;

  constructor(variables: readonly string[], where: string) {
    for (const v of variables) {
      if (this.map.has(v)) continue;
      if (!IDENTIFIER.test(v)) throw new CodegenRefusal(where, `the variable name ${JSON.stringify(v)} is not an identifier`);
      let name = v;
      while (RESERVED.has(name) || [...this.map.values()].includes(name)) name = `${name}_`;
      if (name !== v) this.renamed.push(`$${v} → ${name}`);
      this.map.set(v, name);
    }
  }

  identifier(variable: string): string {
    if (variable === "currentObject" && this.currentObject !== undefined) return this.currentObject;
    const name = this.map.get(variable);
    // `$currentUser` is Mendix's built-in variable for the signed-in user — the same object the
    // `[%CurrentUser%]` token gives (src/data/xpath.ts says so for XPath, where it was already
    // accepted). A flow never binds it, so it is printed as that token rather than refused.
    if (name === undefined && variable === "currentUser") return `f.token("CurrentUser")`;
    if (name === undefined) throw new CodegenRefusal("expression", `$${variable} is not a variable this flow binds`);
    return name;
  }

  has(variable: string): boolean {
    return this.map.has(variable);
  }
}

const quote = (s: string): string => JSON.stringify(s);

/** The line length past which an object literal is broken over lines (the printer re-indents them). */
const WIDTH = 110;

/** `{ a, b }` on one line, or one entry per line when that would be too long to read. */
function braces(entries: readonly string[], lead: number): string {
  if (entries.length === 0) return "{}";
  const oneLine = `{ ${entries.join(", ")} }`;
  if (lead + oneLine.length <= WIDTH) return oneLine;
  return `{\n${entries.map((e) => `  ${e},`).join("\n")}\n}`;
}

/** `[["Shop.Order.OrderDate", "Descending"], …]` — a retrieve's or a sort operation's order. */
function printSortings(sortings: readonly Sorting[]): string {
  return `[${sortings.map((s) => `[${quote(s.attribute)}, ${quote(s.order)}]`).join(", ")}]`;
}

/** An object literal of members a create / change writes: `{ "Shop.Order.Status": value }`. */
function printItems(items: readonly ChangeItem[], print: (e: FlowExpression | undefined, what: string) => string, where: string, lead = 0): string {
  if (items.length === 0) return "{}";
  const entries = items.map((i) => {
    if (i.operation !== "Set") throw new CodegenRefusal(where, `a change item with operation ${i.operation || "(none)"} (only Set is printed)`);
    const member = i.attribute ?? i.association;
    if (!member) throw new CodegenRefusal(where, "a change item that writes neither an attribute nor an association");
    return `${quote(member)}: ${print(i.value, `${member} value`)}`;
  });
  return braces(entries, lead);
}

/** A call's arguments: `{ Order, Buyer: $currentUser }`. */
function printMappings(mappings: readonly ParamMapping[], print: (e: FlowExpression | undefined, what: string) => string, where: string, lead = 0): string {
  if (mappings.length === 0) return "{}";
  const entries = mappings.map((m) => {
    if (!IDENTIFIER.test(m.name)) throw new CodegenRefusal(where, `the parameter name ${quote(m.name)} is not an identifier`);
    const value = print(m.argument, `argument ${m.name}`);
    return value === m.name ? m.name : `${m.name}: ${value}`;
  });
  return braces(entries, lead);
}

/** A message template: its text, and the `{1}`-indexed parameters. */
function printTemplate(t: TextTemplate, print: (e: FlowExpression | undefined, what: string) => string, where: string): string {
  if (t.text === undefined) throw new CodegenRefusal(where, `a message whose text (${t.textId ?? "no id"}) is not in the build's i18n files`);
  if (t.parameters.length === 0) return quote(t.text);
  return `f.template(${quote(t.text)}, [${t.parameters.map((p, i) => print(p, `message parameter ${i + 1}`)).join(", ")}])`;
}

/** Every `$Name` an XPath constraint reads, so the generated retrieve can pass it its own scope. */
export function xpathVariables(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/\$([A-Za-z_][A-Za-z0-9_]*)/g)) if (!out.includes(m[1]!)) out.push(m[1]!);
  return out;
}

/** The generated TypeScript of one flow. Throws `CodegenRefusal` for anything it will not print. */
export function emitFlow(flow: FlowIR): string {
  if (flow.unsupported.length > 0) {
    const u = flow.unsupported[0]!;
    throw new CodegenRefusal(u.where, `${u.modelType}: ${u.reason}`);
  }
  if (flow.kind === "rule" && flow.returnType.kind !== "primitive") throw new CodegenRefusal("signature", "a rule that does not return a primitive");

  const names = new Names(flow.variables.map((v) => v.name), flow.name);
  /**
   * The object an inheritance split is testing, innermost first. A Cast object action has no source of
   * its own: it casts the subject of the split whose branch it is in (a sub-flow that takes an
   * `Admin.Account` and casts it to `Shop.Customer` in the split's Customer branch). The mirror's
   * objects carry their entity, not a static type, so the cast is the same object under a new name.
   */
  const castSubjects: string[] = [];
  /** Names the model binds more than once, or changes afterwards — they are `let`, not `const`. */
  const mutable = new Set<string>();
  const bound = new Map<string, number>();
  for (const v of flow.variables) bound.set(v.name, (bound.get(v.name) ?? 0) + 1);
  for (const [name, times] of bound) if (times > 1) mutable.add(name);
  for (const n of flow.nodesById.values()) {
    if (n.kind !== "activity") continue;
    if (n.action.type === "changeVariable" || n.action.type === "changeList") mutable.add(n.action.variable);
  }

  const print = (e: FlowExpression | undefined, what: string): string => {
    if (e === undefined) return "f.empty";
    if (!e.tree) throw new CodegenRefusal(what, `the expression ${quote(e.source)} did not parse: ${e.error ?? "?"}`);
    return printExpression(e.tree, names, what);
  };

  // --------------------------------------------------------------------------------- activities

  const action = (node: Extract<FlowNode, { kind: "activity" }>): Out[] => {
    const a: FlowAction = node.action;
    const where = `activity ${quote(node.caption.replace(/\s+/g, " ").trim())}`;
    const note = node.caption.replace(/\s+/g, " ").trim() || undefined;
    const p = (e: FlowExpression | undefined, what: string) => print(e, `${where}: ${what}`);
    const decl = (name: string, init: string): Out[] =>
      name === "" ? [{ k: "code", text: `${init};`, ...(note ? { note } : {}) }] : [{ k: "decl", name, mutable: mutable.has(name), init, ...(note ? { note } : {}) }];
    const code = (text: string): Out[] => [{ k: "code", text: `${text};`, ...(note ? { note } : {}) }];
    const id = (v: string) => names.identifier(v);
    /** A lambda over `$currentObject`, as a Filter-by-expression or an aggregate expression reads it. */
    const lambda = (e: FlowExpression | undefined, what: string): string => {
      const outer = names.currentObject;
      names.currentObject = "item";
      try {
        return `(item) => ${p(e, what)}`;
      } finally {
        names.currentObject = outer;
      }
    };

    switch (a.type) {
      case "retrieve": {
        if (a.source.from === "association") {
          const fn = a.source.type.isList ? "followList" : "followObject";
          return decl(a.resultVariable, `f.${fn}(${id(a.source.startVariable)}, ${quote(a.source.association)}, ${quote(a.source.type.entity ?? "")})`);
        }
        if (a.source.range.kind !== "constant") throw new CodegenRefusal(where, "a retrieve with a custom range (limit / offset)");
        const options: string[] = [];
        if (a.source.xpath) {
          if (!a.source.xpath.tree) throw new CodegenRefusal(where, `the XPath constraint ${quote(a.source.xpath.source)} is refused: ${a.source.xpath.error ?? "?"}`);
          options.push(`xpath: ${quote(a.source.xpath.source)}`);
          const vars = xpathVariables(a.source.xpath.source).filter((v) => v !== "currentUser" && v !== "currentSession");
          for (const v of vars) if (!names.has(v)) throw new CodegenRefusal(where, `the XPath constraint reads $${v}, which this flow does not bind`);
          if (vars.length) options.push(`variables: { ${vars.map(id).join(", ")} }`);
        }
        if (a.source.sortings.length) options.push(`sort: ${printSortings(a.source.sortings)}`);
        const fn = a.source.range.singleObject ? "retrieveFirst" : "retrieveList";
        const prefix = `const ${a.resultVariable} = f.${fn}(${quote(a.source.entity)}, `;
        const arg = options.length ? `, ${braces(options, prefix.length)}` : "";
        return decl(a.resultVariable, `f.${fn}(${quote(a.source.entity)}${arg})`);
      }
      case "createObject": {
        const commit = a.commit === "No" ? "" : `, { commit: ${quote(a.commit)} }`;
        const lead = `const ${a.resultVariable} = f.create(${quote(a.entity)}, `.length;
        return decl(a.resultVariable, `f.create(${quote(a.entity)}, ${printItems(a.items, p, where, lead)}${commit})`);
      }
      case "changeObject": {
        const commit = a.commit === "No" ? "" : `, { commit: ${quote(a.commit)} }`;
        const lead = `f.change(${id(a.variable)}, `.length + 4;
        return code(`f.change(${id(a.variable)}, ${printItems(a.items, p, where, lead)}${commit})`);
      }
      case "createVariable":
        return [{ k: "decl", name: names.identifier(a.variable), mutable: mutable.has(a.variable), init: p(a.initialValue, "initial value"), note: `${note ?? "a variable"} — ${a.valueType.raw}` }];
      case "changeVariable":
        return code(`${id(a.variable)} = ${p(a.value, "value")}`);
      case "createList":
        return [{ k: "decl", name: names.identifier(a.variable), mutable: mutable.has(a.variable), init: `f.newList(${quote(a.entity)})`, ...(note ? { note } : {}) }];
      case "changeList": {
        const target = id(a.variable);
        switch (a.operation) {
          case "Add":
            return code(`${target} = f.addToList(${target}, ${p(a.value, "value")})`);
          case "Remove":
            return code(`${target} = f.removeFromList(${target}, ${p(a.value, "value")})`);
          case "Set":
            return code(`${target} = f.asList(${p(a.value, "value")})`);
          case "Clear":
            return code(`${target} = []`);
          default:
            throw new CodegenRefusal(where, `a change-list operation ${a.operation || "(none)"}`);
        }
      }
      case "listOperation": {
        const o = a.operation;
        switch (o.op) {
          case "sort":
            return decl(a.resultVariable, `f.sortList(${id(o.list)}, ${printSortings(o.sortings)})`);
          case "filter":
          case "find": {
            const member = o.attribute ?? o.association;
            if (!member) throw new CodegenRefusal(where, `a ${o.op} with neither an attribute nor an association`);
            return decl(a.resultVariable, `f.${o.op === "filter" ? "filterList" : "findInList"}(${id(o.list)}, ${quote(member)}, ${p(o.expression, "value")})`);
          }
          case "filterByExpression":
          case "findByExpression":
            return decl(a.resultVariable, `f.${o.op === "filterByExpression" ? "filterListBy" : "findInListBy"}(${id(o.list)}, ${lambda(o.expression, "filter expression")})`);
          case "contains":
            return decl(a.resultVariable, `f.listContains(${id(o.list)}, ${id(o.other)})`);
          case "subtract":
            return decl(a.resultVariable, `f.listSubtract(${id(o.list)}, ${id(o.other)})`);
          case "head":
            return decl(a.resultVariable, `f.listHead(${id(o.list)})`);
          default:
            throw new CodegenRefusal(where, `a list operation ${o.modelType || "(none)"}`);
        }
      }
      case "aggregate": {
        const fn = a.function.toLowerCase();
        if (fn !== "sum" && fn !== "count" && fn !== "average" && fn !== "minimum" && fn !== "maximum") throw new CodegenRefusal(where, `the aggregate function ${a.function}`);
        if (fn === "count") return decl(a.resultVariable, `f.count(${id(a.list)})`);
        const over = a.useExpression ? lambda(a.expression, "aggregate expression") : quote(a.attribute ?? "");
        if (!a.useExpression && !a.attribute) throw new CodegenRefusal(where, `a ${a.function} over neither an attribute nor an expression`);
        return decl(a.resultVariable, `f.${fn}(${id(a.list)}, ${over})`);
      }
      case "commit":
        return code(`f.commit(${id(a.variable)}${a.withEvents ? "" : ", { withEvents: false }"})`);
      case "delete":
        return code(`f.delete(${id(a.variable)})`);
      case "microflowCall":
      case "nanoflowCall":
        return decl(a.resultVariable, `f.call(${quote(a.flow)}, ${printMappings(a.parameters, p, where, `const ${a.resultVariable} = f.call(${quote(a.flow)}, `.length)})`);
      case "showMessage":
        return code(`f.showMessage(${quote(a.messageType)}, ${printTemplate(a.template, p, where)})`);
      case "logMessage":
        return code(`f.logMessage(${quote(a.level)}, ${printTemplate(a.template, p, where)})`);
      case "validationFeedback": {
        const member = a.attribute ?? a.association;
        if (!member) throw new CodegenRefusal(where, "validation feedback on neither an attribute nor an association");
        return code(`f.validationFeedback(${id(a.variable)}, ${quote(member)}, ${printTemplate(a.template, p, where)})`);
      }
      case "showPage":
        // M5 plan P4 step 5: every ShowForm is a MARKER — the effect is recorded and reported, and
        // the mirror does not open the page (src/flows/runtime.ts → showPage).
        return code(`f.showPage(${quote(a.page)}, ${printMappings(a.parameters, p, where)})`);
      case "closePage":
        return code("f.closePage()");
      case "cast": {
        const from = castSubjects.at(-1);
        if (from === undefined) throw new CodegenRefusal(where, "a Cast object outside an inheritance split's branch");
        return [{ k: "decl", name: names.identifier(a.variable), mutable: mutable.has(a.variable), init: from, ...(note ? { note } : {}) }];
      }
      default:
        throw new CodegenRefusal(where, `the action ${a.type}${"modelType" in a ? ` (${a.modelType})` : ""} is not printed as TypeScript`);
    }
  };

  // ------------------------------------------------------------------------------------- steps

  let subjects = 0;
  const emitSteps = (steps: readonly Step[]): Out[] =>
    steps.flatMap((step): Out[] => {
      switch (step.kind) {
        case "node": {
          const n = step.node;
          if (n.kind === "end") return [{ k: "return", ...(n.returnValue ? { value: print(n.returnValue, `${flow.name} return value`) } : {}) }];
          if (n.kind === "break") return [{ k: "break" }];
          if (n.kind === "continue") return [{ k: "continue" }];
          if (n.kind === "error") throw new CodegenRefusal("error event", "an Error event (the flow raises an error the mirror does not model)");
          if (n.kind !== "activity") return [];
          if (n.disabled) return [{ k: "comment", text: `(disabled in the model) ${n.caption.replace(/\s+/g, " ").trim()}` }];
          return action(n);
        }
        case "if": {
          const n = step.node;
          if (n.kind !== "split") throw new CodegenRefusal(flow.name, "a boolean branch on a node that is not a split");
          const cond =
            n.condition.kind === "rule"
              ? `f.call(${quote(n.condition.rule)}, ${printMappings(n.condition.parameters, print, `split ${quote(n.caption)}`)})`
              : print(n.condition.expression, `split ${quote(n.caption.replace(/\s+/g, " ").trim())}`);
          const note = n.caption.replace(/\s+/g, " ").trim() || undefined;
          const then = emitSteps(step.then);
          const otherwise = emitSteps(step.else);
          // An empty `else` is dropped; an `if` whose `then` returns keeps the guard-clause shape.
          return [{ k: "if", branches: [{ cond, body: then }], ...(otherwise.length ? { otherwise } : {}), ...(note ? { note } : {}) }];
        }
        case "switch": {
          const n = step.node;
          const note = (n.kind === "split" || n.kind === "inheritanceSplit" ? n.caption : "").replace(/\s+/g, " ").trim() || undefined;
          let value: string;
          if (n.kind === "inheritanceSplit") value = names.identifier(n.variable);
          else if (n.kind === "split" && n.condition.kind === "expression") value = print(n.condition.expression, `split ${quote(note ?? "")}`);
          else throw new CodegenRefusal(flow.name, "a multi-way branch whose subject is not an expression or an object");
          // The subject is read once; a bare variable is already one read, so it needs no name of its own.
          const alias = IDENTIFIER.test(value) ? undefined : `subject${++subjects === 1 ? "" : subjects}`;
          const subject = alias ?? value;
          const branches = step.cases.map((c) => {
            const v = c.value;
            // An inheritance split's "(empty)" case is an InheritanceCase with no entity: it matches an
            // empty object, so it prints as `f.isEmpty` — `f.isA(x, "")` matched nothing and fell to noCase.
            if (v.kind === "inheritance") {
              castSubjects.push(subject);
              try {
                return { cond: v.entity === "" ? `f.isEmpty(${subject})` : `f.isA(${subject}, ${quote(v.entity)})`, body: emitSteps(c.body) };
              } finally {
                castSubjects.pop();
              }
            }
            if (v.kind === "value") return { cond: v.value === "(empty)" ? `f.isEmpty(${subject})` : `f.eq(${subject}, ${quote(v.value)})`, body: emitSteps(c.body) };
            throw new CodegenRefusal(flow.name, "a branch with no case value out of a multi-way split");
          });
          return [
            ...(alias ? [{ k: "decl" as const, name: alias, mutable: false, init: value, ...(note ? { note } : {}) }] : []),
            { k: "if", branches, otherwise: [{ k: "code", text: `f.noCase(${quote(note ?? flow.name)}, ${subject});` }], ...(alias || !note ? {} : { note }) },
          ];
        }
        case "loop": {
          const n = step.node;
          if (n.kind !== "loop") throw new CodegenRefusal(flow.name, "a loop step on a node that is not a loop");
          if (n.source.kind === "list") return [{ k: "for", item: names.identifier(n.source.iterator), list: names.identifier(n.source.list), body: emitSteps(step.body) }];
          if (n.source.kind !== "while") throw new CodegenRefusal(flow.name, "a loop over an unmodelled source");
          // A `while` loop (P6). Mendix has no iteration limit; the mirror renders synchronously, so
          // a condition that never goes false would hang the page. `f.loopGuard` counts the
          // iterations of THIS loop and throws past its ceiling — a marker, never a frozen tab.
          const note = `while ${n.source.condition?.source.replace(/\s+/g, " ").trim() ?? ""}`.trim();
          return [
            {
              k: "while",
              guard: quote(`${flow.name}: ${note}`),
              cond: print(n.source.condition, `loop in ${flow.name}`),
              body: emitSteps(step.body),
              note,
            },
          ];
        }
      }
    });

  const structured = structureBody(flow, flow.body, flow.name, new Map());
  const body = emitSteps(structured.steps);

  // ------------------------------------------------------------- parameters, usage and hoisting

  const text = (o: Out): string[] => {
    switch (o.k) {
      case "decl":
        return o.init === undefined ? [] : [o.init];
      case "code":
        return [o.text];
      case "return":
        return o.value === undefined ? [] : [o.value];
      case "if":
        return o.branches.map((b) => b.cond);
      case "for":
        return [o.list];
      case "while":
        return [o.cond];
      default:
        return [];
    }
  };
  const children = (o: Out): Out[][] => (o.k === "if" ? [...o.branches.map((b) => b.body), ...(o.otherwise ? [o.otherwise] : [])] : o.k === "for" || o.k === "while" ? [o.body] : []);

  /** Where each name is declared and where it is read, as block paths (`"0.1"`). */
  const declaredAt = new Map<string, string>();
  const declarations_ = new Map<string, number>();
  const usedAt = new Map<string, string[]>();
  const scan = (list: readonly Out[], path: string): void => {
    for (const o of list) {
      if (o.k === "decl") declarations_.set(o.name, (declarations_.get(o.name) ?? 0) + 1);
      if (o.k === "decl" && !declaredAt.has(o.name)) declaredAt.set(o.name, path);
      if (o.k === "for") usedAt.set(o.item, [...(usedAt.get(o.item) ?? []), `${path}.for`]);
      for (const s of text(o)) {
        // Only IDENTIFIERS count as a use — never a name inside a string literal. An entity or
        // member name reads like one (`"Shop.OrderTotals.Lines"` holds the token `OrderTotals`),
        // and counting it hoisted a variable named `OrderTotals`, which one branch declares and
        // nothing else reads, to the top of the flow (P6).
        for (const m of s.replace(/"(?:[^"\\]|\\.)*"/g, '""').matchAll(/\b[A-Za-z_][A-Za-z0-9_]*\b/g)) {
          const name = m[0];
          if (o.k === "decl" && name === o.name) continue;
          usedAt.set(name, [...(usedAt.get(name) ?? []), path]);
        }
      }
      children(o).forEach((c, i) => scan(c, `${path}.${i}`));
    }
  };
  scan(body, "");

  const isUsed = (name: string): boolean => (usedAt.get(name) ?? []).length > 0;
  /** A name a nested block declares and something outside it reads must be hoisted (see the header). */
  const hoisted = new Set<string>();
  for (const [name, at] of declaredAt) {
    if ((declarations_.get(name) ?? 0) > 1) hoisted.add(name);
    if (at === "") continue;
    if ((usedAt.get(name) ?? []).some((u) => u !== at && !u.startsWith(`${at}.`))) hoisted.add(name);
  }

  // --------------------------------------------------------------------------------- printing

  const lines: string[] = [];
  /** Set when a declaration needs the `Value` type (a `let` the model reassigns). */
  let needsValue = false;
  /** One statement, re-indented: a multi-line object literal's continuation lines follow the block. */
  const write = (indent: string, s: string) => {
    for (const [i, line] of s.split("\n").entries()) lines.push(line === "" ? "" : `${indent}${i === 0 ? "" : ""}${line}`);
  };
  const blank = () => {
    if (lines.length > 0 && lines[lines.length - 1] !== "" && !/[{(]$/.test(lines[lines.length - 1]!)) lines.push("");
  };
  /** Does a block end in something that leaves the flow, so an `else` around the rest is noise? */
  const leaves = (body: readonly Out[]): boolean => {
    const last = body[body.length - 1];
    return last !== undefined && (last.k === "return" || last.k === "break" || last.k === "continue");
  };
  /** A block's statements; a branch the model leaves empty says so rather than being an empty `{}`. */
  const printBlock = (list: readonly Out[], indent: string): void => {
    if (list.length === 0) write(indent, "// the model's branch does nothing here");
    else printOut(list, indent);
  };
  const printOut = (list: readonly Out[], indent: string): void => {
    for (const o of list) {
      switch (o.k) {
        case "comment":
          blank();
          write(indent, `// ${o.text}`);
          break;
        case "decl": {
          blank();
          if (o.note) write(indent, `// ${o.note}`);
          const name = isUsed(o.name) ? o.name : `_${o.name}`;
          const init = o.init ?? "f.empty";
          if (hoisted.has(o.name)) write(indent, `${name} = ${init};`);
          else if (o.mutable) {
            needsValue = true;
            write(indent, `let ${name}: Value = ${init};`);
          } else write(indent, `const ${name} = ${init};`);
          break;
        }
        case "code":
          blank();
          if (o.note) write(indent, `// ${o.note}`);
          write(indent, o.text);
          break;
        case "return":
          blank();
          write(indent, o.value === undefined ? "return;" : `return ${o.value};`);
          break;
        case "break":
          write(indent, "break;");
          break;
        case "continue":
          write(indent, "continue;");
          break;
        case "if": {
          blank();
          if (o.note) write(indent, `// ${o.note}`);
          // A single branch that leaves the flow keeps the guard-clause shape: the rest stays flat.
          const flatten = o.branches.length === 1 && o.otherwise !== undefined && leaves(o.branches[0]!.body);
          o.branches.forEach((b, i) => {
            write(indent, `${i === 0 ? "if" : "} else if"} (${b.cond}) {`);
            printBlock(b.body, `${indent}  `);
          });
          if (o.otherwise && !flatten) {
            write(indent, "} else {");
            printBlock(o.otherwise, `${indent}  `);
          }
          write(indent, "}");
          if (o.otherwise && flatten) printOut(o.otherwise, indent);
          break;
        }
        case "for":
          blank();
          if (o.note) write(indent, `// ${o.note}`);
          write(indent, `for (const ${o.item} of f.items(${o.list})) {`);
          printBlock(o.body, `${indent}  `);
          write(indent, "}");
          break;
        case "while":
          blank();
          if (o.note) write(indent, `// ${o.note}`);
          write(indent, `while (f.loopGuard(${o.guard}, ${o.cond})) {`);
          printBlock(o.body, `${indent}  `);
          write(indent, "}");
          break;
      }
    }
  };

  const usedParams = flow.parameters.filter((x) => isUsed(names.identifier(x.name)));
  const unusedParams = flow.parameters.filter((x) => !isUsed(names.identifier(x.name)));
  const signature = flow.parameters.map((x) => `${x.name}: ${x.type.raw}`).join(", ") || "(none)";
  const header = [
    "/**",
    ` * ${flow.name} — ${flow.kind}, GENERATED from the model by \`npm run flows:generate\`.`,
    " *",
    ` * Parameters: ${signature}`,
    ` * Returns:    ${flow.returnType.raw || "nothing"}`,
    ...(flow.allowedRoles.length ? [` * May be called from the client by: ${flow.allowedRoles.join(", ")}`] : []),
    ...(unusedParams.length ? [` * Not read by the body: ${unusedParams.map((x) => x.name).join(", ")}`] : []),
    ...(names.renamed.length ? [` * Renamed to be a TypeScript identifier: ${names.renamed.join(", ")}`] : []),
    " *",
    " * DO NOT EDIT BY HAND — `npm run flows:check` fails when this file drifts from the model, and",
    " * `npm run flows:generate` rewrites it. To change behaviour, edit a copy in src/flows/overrides/",
    " * (which the registry resolves first), and build the real change in Studio Pro.",
    " */",
  ];

  const declarations: string[] = [];
  for (const p of usedParams) {
    const name = names.identifier(p.name);
    if (mutable.has(p.name)) needsValue = true;
    declarations.push(`  ${mutable.has(p.name) ? `let ${name}: Value` : `const ${name}`} = f.param(args, ${quote(p.name)});`);
  }
  for (const name of hoisted) declarations.push(`  let ${isUsed(name) ? name : `_${name}`}: Value;`);

  printOut(body, "  ");

  const usesValue = needsValue || hoisted.size > 0;
  // A flow whose body never touches the runtime (an empty nanoflow, start → end, such as a
  // placeholder button action) still gets its handle, but `_`-prefixed so `no-unused-vars` accepts it.
  const runtimeName = [...declarations, ...lines].some((l) => /\bf\b/.test(l)) ? "f" : "_f";
  return [
    ...header,
    `import { flowRuntime, type GeneratedFlow${usesValue ? ", type Value" : ""} } from "../../runtime.ts";`,
    "",
    `export const ${names.identifier.name === "" ? "flow" : safeExportName(flow)}: GeneratedFlow = {`,
    `  name: ${quote(flow.name)},`,
    `  kind: ${quote(flow.kind === "nanoflow" ? "nanoflow" : "microflow")},`,
    `  parameters: [${flow.parameters.map((x) => `{ name: ${quote(x.name)}${x.type.kind === "object" ? `, entity: ${quote(x.type.entity!)}` : ""} }`).join(", ")}],`,
    `  run(${usedParams.length ? "args" : "_args"}, ctx) {`,
    `    const ${runtimeName} = flowRuntime(ctx, ${quote(flow.name)});`,
    ...declarations.map((d) => `  ${d}`),
    ...(declarations.length ? [""] : []),
    ...lines.map((l) => (l === "" ? "" : `  ${l}`)),
    "  },",
    "};",
    "",
  ].join("\n");
}

/** The exported const's name: the flow's short name, made a TypeScript identifier. */
export function safeExportName(flow: FlowIR): string {
  const base = flow.shortName.replace(/[^A-Za-z0-9_]/g, "_");
  return IDENTIFIER.test(base) ? base : `flow_${base}`;
}
