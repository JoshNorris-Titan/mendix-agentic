/**
 * ESLint for the mirror (`npm run lint`, S7). Two layers:
 *
 * 1. THE PAGE RULES — src/pages/**\/*.tsx, the mirrored pages. A page is DATA, not code: the
 *    translator (translator/parse.ts, translator/emit.ts) reads it as a tree of library components
 *    with literal props, and `patch` turns an edit of it into model ops. The rules make an edit
 *    that would break that fail at lint time, with a message, instead of at emit time:
 *      mirror/page-imports        imports only from src/components/**, src/layouts/** and
 *                                 src/data's MirrorRuntime (+ `import type` from react)
 *      mirror/library-components  every JSX element is a component imported from those modules
 *      mirror/no-raw-html         no <div>, <span>, … — HTML is what the components render
 *      mirror/literal-props       props and children are literals: strings, numbers, booleans,
 *                                 null, object / array literals (`raw={…}`, `designProperties={…}`),
 *                                 JSX (slot props such as `Main={…}`), or a top-level literal const
 *                                 (`page={REPORTS}`); no spreads, calls, operators or variables
 *    registry.ts, pages.ts, index.ts and materialized.ts in src/pages/ are not pages (plain data;
 *    the component map) and get only the baseline, as does render.tsx — the page INTERPRETER,
 *    which is code by definition (see NOT_A_PAGE). test/S7/lint/*.page.txt are pages that must FAIL these rules; they are not
 *    .tsx on purpose (tsc would type-check them) and test/S7/lint.test.ts lints them as if they
 *    were in src/pages/.
 *
 * 2. THE BASELINE — every TS / JS file in ui/: @eslint/js recommended, typescript-eslint
 *    recommended (syntax only, no type information: fast, and `npm run typecheck` is the type
 *    gate), eslint-plugin-react's recommended + jsx-runtime, and the two classic React hook rules.
 *    Deviations from those presets are listed below with the reason.
 */
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const UI_ROOT = dirname(fileURLToPath(import.meta.url));
const posix = (p) => p.split(sep).join("/");

/** Where an import resolves, relative to ui/ (forward slashes), or null for a bare specifier. */
function importTarget(filename, source) {
  if (!source.startsWith(".")) return null;
  return posix(relative(UI_ROOT, resolve(dirname(filename), source)));
}

const LIBRARY = /^src\/(components|layouts)(\/|$)/;
const RUNTIME = /^src\/data(\/index\.ts|\/MirrorRuntime\.tsx)?$/;

/** "library" | "runtime" | null (not allowed) for an import source seen from `filename`. */
function importKind(filename, source) {
  const target = importTarget(filename, source);
  if (target === null) return null;
  if (LIBRARY.test(target)) return "library";
  if (RUNTIME.test(target)) return "runtime";
  return null;
}

const typeOnly = (node) => node.importKind === "type" || (node.specifiers.length > 0 && node.specifiers.every((s) => s.importKind === "type"));

const pageImports = {
  meta: { type: "problem", docs: { description: "A mirrored page imports only library components (src/components, src/layouts) and MirrorRuntime." }, schema: [] },
  create(context) {
    const where = "a page imports only from src/components, src/layouts and src/data's MirrorRuntime (and `import type` from react)";
    return {
      ImportDeclaration(node) {
        const source = String(node.source.value);
        if (source === "react") {
          if (!typeOnly(node)) context.report({ node, message: `only \`import type\` from react: a page is data, not code (${where})` });
          return;
        }
        const kind = importKind(context.filename, source);
        if (kind === "library") return;
        if (kind === "runtime") {
          const bad = node.specifiers.filter((s) => s.type !== "ImportSpecifier" || (s.imported.name ?? s.imported.value) !== "MirrorRuntime");
          for (const s of bad) context.report({ node: s, message: `only MirrorRuntime may be imported from src/data (${where})` });
          return;
        }
        context.report({ node, message: `"${source}" is not a library module: ${where}` });
      },
      ImportExpression(node) {
        context.report({ node, message: `no dynamic import in a page (${where})` });
      },
      ExportAllDeclaration(node) {
        context.report({ node, message: "a page re-exports nothing" });
      },
      ExportNamedDeclaration(node) {
        if (node.source) context.report({ node, message: "a page re-exports nothing" });
      },
    };
  },
};

const libraryComponents = {
  meta: { type: "problem", docs: { description: "Every JSX element in a mirrored page is an imported library component." }, schema: [] },
  create(context) {
    const imported = new Set();
    return {
      Program(program) {
        for (const stmt of program.body) {
          if (stmt.type !== "ImportDeclaration" || !importKind(context.filename, String(stmt.source.value))) continue;
          for (const s of stmt.specifiers) imported.add(s.local.name);
        }
      },
      JSXOpeningElement(node) {
        const n = node.name;
        if (n.type === "JSXIdentifier") {
          if (/^[a-z]/.test(n.name) || n.name.includes("-")) return; // mirror/no-raw-html reports it
          if (!imported.has(n.name)) context.report({ node: n, message: `<${n.name}> is not a library component imported from src/components, src/layouts or MirrorRuntime` });
          return;
        }
        context.report({ node: n, message: "only plain component names (no <A.B>, no namespaces): a page is a tree of library components" });
      },
    };
  },
};

const noRawHtml = {
  meta: { type: "problem", docs: { description: "No raw HTML elements in a mirrored page." }, schema: [] },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const n = node.name;
        const tag = n.type === "JSXIdentifier" ? n.name : n.type === "JSXNamespacedName" ? `${n.namespace.name}:${n.name.name}` : null;
        if (tag && (/^[a-z]/.test(tag) || tag.includes("-") || tag.includes(":"))) {
          context.report({ node: n, message: `raw HTML element <${tag}>: a page uses library components only — the HTML is what each component renders, golden-tested against the Mendix widget` });
        }
      },
    };
  },
};

/** Why a node is not a literal value, or null when it is one. */
function notLiteral(node, consts) {
  switch (node.type) {
    case "Literal":
      return node.regex || typeof node.value === "bigint" ? "a regular expression / bigint" : null;
    case "TemplateLiteral":
      return node.expressions.length ? "a template literal with substitutions" : null;
    case "UnaryExpression":
      return node.operator === "-" && node.argument.type === "Literal" && typeof node.argument.value === "number" ? null : `the operator ${node.operator}`;
    case "ArrayExpression":
      for (const e of node.elements) {
        if (e === null) return "an array hole";
        if (e.type === "SpreadElement") return "a spread";
        const why = notLiteral(e, consts);
        if (why) return why;
      }
      return null;
    case "ObjectExpression":
      for (const p of node.properties) {
        if (p.type === "SpreadElement") return "a spread";
        if (p.computed) return "a computed key";
        if (p.method || p.kind !== "init") return "a method or accessor";
        if (p.shorthand) return `the shorthand property "${p.key.name}" (a variable)`;
        const why = notLiteral(p.value, consts);
        if (why) return why;
      }
      return null;
    case "JSXElement":
    case "JSXFragment":
      return null; // a slot's widgets — their own props are checked where they are
    case "Identifier":
      return consts.has(node.name) ? null : `the variable "${node.name}" (only a top-level literal const may be named)`;
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
      return notLiteral(node.expression, consts);
    default:
      return `a ${node.type}`;
  }
}

const literalProps = {
  meta: { type: "problem", docs: { description: "Props and children of a mirrored page are literals." }, schema: [] },
  create(context) {
    const consts = new Set();
    const check = (expr, what) => {
      if (expr.type === "JSXEmptyExpression") return;
      const why = notLiteral(expr, consts);
      if (why) context.report({ node: expr, message: `${what} is computed (${why}), not a literal: a page is data the translator reads, never runs` });
    };
    return {
      Program(program) {
        for (const stmt of program.body) {
          const decl = stmt.type === "ExportNamedDeclaration" ? stmt.declaration : stmt;
          if (!decl || decl.type !== "VariableDeclaration" || decl.kind !== "const") continue;
          for (const d of decl.declarations) if (d.id.type === "Identifier" && d.init && !notLiteral(d.init, new Set())) consts.add(d.id.name);
        }
      },
      JSXSpreadAttribute(node) {
        context.report({ node, message: "spread props are not allowed: every prop is written out as a literal" });
      },
      JSXSpreadChild(node) {
        context.report({ node, message: "spread children are not allowed" });
      },
      JSXAttribute(node) {
        if (node.value && node.value.type === "JSXExpressionContainer") check(node.value.expression, `prop "${node.name.type === "JSXIdentifier" ? node.name.name : "?"}"`);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type === "JSXAttribute") return;
        check(node.expression, "a child");
      },
    };
  },
};

export const mirrorPlugin = {
  meta: { name: "mirror-pages" },
  rules: { "page-imports": pageImports, "library-components": libraryComponents, "no-raw-html": noRawHtml, "literal-props": literalProps },
};

export const PAGE_FILES = ["src/pages/**/*.tsx"];

/**
 * The one `.tsx` in `src/pages/` that is CODE, not a page. `src/pages/render.tsx` is the page
 * INTERPRETER — it holds no JSX at all, it calls `createElement` on the IR `translator/seed.ts`
 * builds, and it necessarily imports the translator, which the page rules forbid a page from doing.
 * It is the thing that makes the other pages data rather than a relaxation of the rules that keep
 * them that way: `registry.ts`, `pages.ts`, `index.ts` and `materialized.ts` are exempt for the
 * same reason and are already `.ts`.
 */
export const NOT_A_PAGE = ["src/pages/render.tsx"];

export default defineConfig([
  // demo/widgets/: vendored, minified third-party bundles (Motion, Presence) that the motion demo imports.
  globalIgnores(["node_modules/", "out/", ".cache/", "test-results/", "playwright-report/", "demo/widgets/"]),
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node, ...globals.browser },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      // `_`-prefixed parameters are the codebase's convention for "required by the signature, unused".
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      // `cond ? a() : b()` and `x && f()` as statements are used deliberately (fixtures/pull-model.mjs).
      "@typescript-eslint/no-unused-expressions": ["error", { allowTernary: true, allowShortCircuit: true }],
    },
  },
  {
    files: ["**/*.tsx"],
    extends: [react.configs.flat.recommended, react.configs.flat["jsx-runtime"]],
    plugins: { "react-hooks": reactHooks },
    settings: { react: { version: "19.2" } },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      // Props are typed with TypeScript; prop-types are not used anywhere.
      "react/prop-types": "off",
    },
  },
  // ---- deviations for existing code (S7 lints the whole tree; each is by design, not a bug)
  {
    // A single function EXPRESSION by design: shot and the S5 browser test read the file's text and
    // run it with page.evaluate(`(${source})(opts)`).
    files: ["src/app/collect-styles.browser.js"],
    rules: { "@typescript-eslint/no-unused-expressions": "off" },
  },
  {
    // Declarations for the Mendix client's untyped modules, and the golden stubs that feed them.
    files: ["**/*.d.ts", "test/golden/**"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  {
    // `SIDES` is used only in a type position (`(typeof SIDES)[number]`) — typescript-eslint counts
    // that as unused, which is not what the code means.
    files: ["src/components/designProperties.ts"],
    rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^(_|SIDES$)", caughtErrors: "none" }] },
  },
  {
    // vi.mock factories replace the Mendix client's minified hook `u` (mZJhjsaS.js) with one that
    // calls useState — a hook, but the rule cannot know a one-letter name is one.
    files: ["test/S3/layout-widgets.test.tsx", "test/S3/topbar.test.tsx"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // S4's test imports `fixturePage` and never uses it: a dead import (reported to the orchestrator),
    // not a bug — S7 does not edit S4's files.
    files: ["test/S4/data.test.tsx"],
    rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^(_|fixturePage$)", caughtErrors: "none" }] },
  },
  {
    // src/flows/generated/** is written by `npm run flows:generate` from the app's own microflows,
    // and is kept FAITHFUL to them: a split whose condition is the literal `true` (e.g.
    // Main.ACT_Timesheet_Draft's "Set to draft?") prints as `if (true)`, because that is what the
    // model says and a reviewer compares the two side by side. Editing it out would make the file
    // disagree with the flow it is a rendering of, and `npm run flows:check` would fail anyway.
    files: ["src/flows/generated/**/*.ts"],
    rules: { "no-constant-condition": "off" },
  },
  {
    files: PAGE_FILES,
    ignores: NOT_A_PAGE,
    plugins: { mirror: mirrorPlugin },
    rules: {
      "mirror/page-imports": "error",
      "mirror/library-components": "error",
      "mirror/no-raw-html": "error",
      "mirror/literal-props": "error",
      // A page's JSX TEXT is the MODEL's caption, verbatim (`seed` writes it). Escaping an
      // apostrophe there — react/no-unescaped-entities' advice — would make the page differ from
      // the model it is a rendering of, and `emit` would write the entity back into the caption.
      // Three of the 59 pages have one ("this consultant's timesheet", …). Off for pages only.
      "react/no-unescaped-entities": "off",
    },
  },
]);
