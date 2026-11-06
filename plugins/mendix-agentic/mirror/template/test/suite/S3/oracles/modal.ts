/**
 * Oracles for the runtime's popup chrome — the REAL `Modal` and `Overlay` components of the
 * Mendix client (Node / Vitest side).
 *
 * The client does not export them (mendix/index.js exports only asPluginWidget, startApp,
 * startEmbeddedApp and validateArguments), and it renders them only from its own `Popups` / `App`
 * under a running session. So their source text is taken out of the install's `mendix/index.js`
 * and evaluated with its REAL dependencies, imported from the same install (./client-source.ts):
 *
 * - Modal: the contiguous run of top-level declarations from `const style={height:"100%"…`
 *   (ModalContent, ModalHeader, ModalResizer, the placement helpers) to the end of
 *   `function Modal(` (the next declaration is `function LoginDialog`).
 * - Overlay: `function Overlay(…)` (the underlay), up to `let showReloadNotificationHandler`.
 *
 *   classNames              the client's classnames
 *   translate               system texts: the close button's "close"
 *   focus helpers + consts  getFocus, setFocus, findFirst, moveFocusTo, isMobileDevice,
 *                           DISABLE_INTERACTION_ATTRIBUTE, FOCUS_CAPTURING_MODAL / _NON_MODAL
 *   (each found by name in this version's chunks, ../../S4/client-chunks.ts)
 *   jsx, jsxs, Fragment     react/jsx-runtime    (the deduped React the widgets use)
 *   useRef … useEffect      react
 *   reactDomExports         react-dom            (createPortal)
 * The only stand-in is `observeFirstLoadDone` (a mobx reaction on the page's store backend). Modal
 * calls it only when given a `form`; the oracle never passes one, so the stand-in throws if it is
 * ever reached. Without a form, Modal runs `handleFinishOpening()` directly in its mount effect —
 * what it does once a real popup's first load is done.
 *
 * Here, before evaluating, the free identifiers of each region are computed with Babel's scope
 * analysis and must be injected dependencies or plain browser/JS globals; anything new (an
 * upgraded client) fails loudly instead of evaluating against a missing dependency.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "@babel/parser";
import type { ComponentType } from "react";
import { loadConfig } from "../../../../src/config.ts";
import { DEPENDENCIES, evaluateRegion, GLOBALS, MODAL_REGION, OVERLAY_REGION, sliceRegion, type Region } from "./client-source.ts";

export { MODAL_REGION, OVERLAY_REGION };

export interface ExtractedSource {
  file: string;
  source: string;
  freeIdentifiers: string[];
}

/**
 * Babel's traverse, for its scope analysis. The suite's package.json lists it (SPB-175; before, it
 * came only through @babel/core, under @vitejs/plugin-react). It has no types for this Babel's AST,
 * so it is imported by a computed name with the one call this file makes typed here, and an app
 * without it fails loudly at this import.
 */
type Traverse = (ast: unknown, visitors: { Program(path: { scope: unknown }): void }) => void;
const TRAVERSE = "@babel/traverse";
const traverseModule = (await import(/* @vite-ignore */ TRAVERSE)) as { default: Traverse | { default: Traverse } };
const traverse: Traverse = typeof traverseModule.default === "function" ? traverseModule.default : traverseModule.default.default;

/** A region of the install's mendix/index.js, with its free identifiers. */
export function extractClientSource(region: Region): ExtractedSource {
  const file = resolve(loadConfig().mendixPackage, "index.js");
  const source = sliceRegion(readFileSync(file, "utf8"), region, file);
  const ast = parse(source, { sourceType: "script", plugins: ["jsx"] });
  const free = new Set<string>();
  traverse(ast, {
    Program(path: { scope: unknown }) {
      for (const name of Object.keys((path.scope as unknown as { globals: Record<string, unknown> }).globals)) free.add(name);
    },
  });
  return { file, source, freeIdentifiers: [...free].sort() };
}

function checkedEvaluate(region: Region, exported: string): ComponentType<Record<string, unknown>> {
  const extracted = extractClientSource(region);
  const unknown = extracted.freeIdentifiers.filter((n) => !(n in DEPENDENCIES) && !GLOBALS.has(n));
  if (unknown.length > 0) {
    throw new Error(`${extracted.file}: ${exported}'s source uses identifiers the oracle does not provide: ${unknown.join(", ")}`);
  }
  return evaluateRegion(extracted.source, exported);
}

let modal: ComponentType<Record<string, unknown>> | undefined;
let overlay: ComponentType<Record<string, unknown>> | undefined;

/** The real client Modal, evaluated from the install's source with its real dependencies. */
export function realModal(): ComponentType<Record<string, unknown>> {
  return (modal ??= checkedEvaluate(MODAL_REGION, "Modal"));
}

/** The real client Overlay (`div.mx-underlay`, portalled into document.body). */
export function realOverlay(): ComponentType<Record<string, unknown>> {
  return (overlay ??= checkedEvaluate(OVERLAY_REGION, "Overlay"));
}
