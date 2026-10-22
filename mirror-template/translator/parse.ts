/**
 * TSX source → IR, by parsing the JSX AST with @babel/parser — the module is never imported or
 * run. Reads exactly what ./print.ts writes, and the hand-built pages (src/pages/*.tsx): the one
 * exported function that returns JSX, top-level `const NAME = <literal>` declarations (so
 * `page={REPORTS}` resolves), and literal prop values only — strings, numbers, booleans, null,
 * objects, arrays, template literals without substitutions, JSX. Anything else (a call, a spread,
 * an unknown identifier) is an error with its line number: a page is data, not code.
 *
 * JSX children are read the way React's JSX transform reads them (@babel/types
 * `react.buildChildren`: line-trimmed text, `{…}` expressions, empty expressions dropped).
 */
import { parse as babelParse } from "@babel/parser";
import * as t from "@babel/types";
import { JsxElement, JsxExpression, JsxFragment, JsxText, type JsxChild, type PropValue } from "./ir.ts";

export interface ParsedModule {
  /** The JSX the exported function returns. */
  root: JsxElement;
  /** The exported function's name. */
  component: string;
  /** Top-level `const` literals. */
  constants: ReadonlyMap<string, PropValue>;
  /** Import specifiers by module path. */
  imports: ReadonlyMap<string, readonly string[]>;
}

export class TsxParseError extends Error {}

function fail(node: t.Node | null | undefined, file: string, message: string): never {
  const loc = node?.loc ? `${file}:${node.loc.start.line}:${node.loc.start.column + 1}` : file;
  throw new TsxParseError(`${loc}: ${message}`);
}

export function parseModule(source: string, file = "<tsx>"): ParsedModule {
  const ast = babelParse(source, { sourceType: "module", plugins: ["jsx", "typescript"] });
  const constants = new Map<string, PropValue>();
  const imports = new Map<string, string[]>();
  const functions: Array<{ name: string; jsx: t.JSXElement | t.JSXFragment }> = [];

  for (const stmt of ast.program.body) {
    if (t.isImportDeclaration(stmt)) {
      imports.set(stmt.source.value, stmt.specifiers.map((s) => s.local.name));
      continue;
    }
    const decl = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
    if (t.isVariableDeclaration(decl) && decl.kind === "const") {
      for (const d of decl.declarations) {
        if (t.isIdentifier(d.id) && d.init) {
          try {
            constants.set(d.id.name, value(d.init, file, constants));
          } catch (e) {
            if (!(e instanceof TsxParseError)) throw e; // a non-literal const is not usable as a value; fine
          }
        }
      }
    }
    if (t.isExportNamedDeclaration(stmt) && t.isFunctionDeclaration(decl) && decl.id) {
      const ret = decl.body.body.find((s): s is t.ReturnStatement => t.isReturnStatement(s));
      const arg = ret?.argument;
      if (arg && (t.isJSXElement(arg) || t.isJSXFragment(arg))) functions.push({ name: decl.id.name, jsx: arg });
    }
  }
  if (functions.length !== 1) fail(null, file, `expected exactly one exported function returning JSX, found ${functions.length}`);
  const fn = functions[0]!;
  if (!t.isJSXElement(fn.jsx)) fail(fn.jsx, file, "the exported function must return one element, not a fragment");
  return { root: element(fn.jsx, file, constants), component: fn.name, constants, imports };
}

function element(node: t.JSXElement, file: string, constants: ReadonlyMap<string, PropValue>): JsxElement {
  const nameNode = node.openingElement.name;
  if (!t.isJSXIdentifier(nameNode)) fail(nameNode, file, "only plain component names are allowed (no member or namespaced tags)");
  const props: Array<[string, PropValue]> = [];
  for (const attr of node.openingElement.attributes) {
    if (!t.isJSXAttribute(attr)) fail(attr, file, "spread props are not allowed");
    if (!t.isJSXIdentifier(attr.name)) fail(attr, file, "namespaced props are not allowed");
    const name = attr.name.name;
    if (props.some(([n]) => n === name)) fail(attr, file, `prop "${name}" is given twice`);
    const v = attr.value;
    let pv: PropValue;
    if (v === null || v === undefined) pv = true;
    else if (t.isStringLiteral(v)) pv = v.value;
    else if (t.isJSXExpressionContainer(v)) {
      if (t.isJSXEmptyExpression(v.expression)) fail(v, file, `prop "${name}" is empty`);
      pv = value(v.expression, file, constants);
    } else if (t.isJSXElement(v)) pv = element(v, file, constants);
    else if (t.isJSXFragment(v)) pv = fragment(v, file, constants);
    else fail(v, file, `prop "${name}" has an unsupported value`);
    props.push([name, pv]);
  }
  return new JsxElement(nameNode.name, props, children(node, file, constants));
}

function fragment(node: t.JSXFragment, file: string, constants: ReadonlyMap<string, PropValue>): JsxFragment {
  return new JsxFragment(children(node, file, constants));
}

function children(node: t.JSXElement | t.JSXFragment, file: string, constants: ReadonlyMap<string, PropValue>): JsxChild[] {
  const out: JsxChild[] = [];
  for (const c of t.react.buildChildren(node as t.JSXElement)) {
    if (t.isStringLiteral(c)) out.push(new JsxText(c.value));
    else if (t.isJSXElement(c)) out.push(element(c, file, constants));
    else if (t.isJSXFragment(c)) out.push(fragment(c, file, constants));
    else if (t.isJSXSpreadChild(c)) fail(c, file, "spread children are not allowed");
    else {
      const v = value(c as t.Expression, file, constants);
      out.push(typeof v === "string" ? new JsxText(v) : new JsxExpression(v));
    }
  }
  return out;
}

function value(node: t.Node, file: string, constants: ReadonlyMap<string, PropValue>): PropValue {
  if (t.isStringLiteral(node)) return node.value;
  if (t.isNumericLiteral(node)) return node.value;
  if (t.isBooleanLiteral(node)) return node.value;
  if (t.isNullLiteral(node)) return null;
  if (t.isTemplateLiteral(node)) {
    if (node.expressions.length > 0) fail(node, file, "template literals with substitutions are not allowed");
    const cooked = node.quasis[0]?.value.cooked;
    if (cooked === null || cooked === undefined) fail(node, file, "invalid escape in template literal");
    return cooked;
  }
  if (t.isUnaryExpression(node) && node.operator === "-" && t.isNumericLiteral(node.argument)) return -node.argument.value;
  if (t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isTSNonNullExpression(node)) return value(node.expression, file, constants);
  if (t.isJSXElement(node)) return element(node, file, constants);
  if (t.isJSXFragment(node)) return fragment(node, file, constants);
  if (t.isArrayExpression(node)) {
    return node.elements.map((e) => {
      if (e === null || t.isSpreadElement(e)) fail(node, file, "array holes and spreads are not allowed");
      return value(e, file, constants);
    });
  }
  if (t.isObjectExpression(node)) {
    const out: Record<string, PropValue> = {};
    for (const p of node.properties) {
      if (!t.isObjectProperty(p) || p.computed) fail(p, file, "only plain `key: value` properties are allowed");
      const key = t.isIdentifier(p.key) ? p.key.name : t.isStringLiteral(p.key) ? p.key.value : t.isNumericLiteral(p.key) ? String(p.key.value) : fail(p.key, file, "unsupported key");
      if (Object.prototype.hasOwnProperty.call(out, key)) fail(p, file, `key "${key}" is given twice`);
      Object.defineProperty(out, key, { value: value(p.value, file, constants), enumerable: true, writable: true, configurable: true });
    }
    return out;
  }
  if (t.isIdentifier(node)) {
    if (constants.has(node.name)) return constants.get(node.name)!;
    fail(node, file, `"${node.name}" is not a top-level literal constant`);
  }
  fail(node, file, `a ${node.type} is not a literal value`);
}
