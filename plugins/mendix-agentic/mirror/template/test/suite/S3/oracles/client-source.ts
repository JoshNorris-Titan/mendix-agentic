/**
 * The dependency half of the popup-chrome oracle (see ./modal.ts for the why). Slices a region out
 * of the install's mendix/index.js source TEXT and evaluates it with its real dependencies, which
 * are found by name (Node / Vitest only: the lookup reads the install's files).
 * The free-identifier check needs Babel, so it lives in ./modal.ts and gates every use.
 */
import * as React from "react";
import * as ReactDom from "react-dom";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import type { ComponentType } from "react";
import { clientExports } from "../../S4/client-chunks.ts";

// The client's own helpers, found by name in this app's Mendix version (../../S4/client-chunks.ts):
// on 11.12.2 they are BiTvSXVc.js (classNames), BVREe3yJ.js (translate) and Buf5dDez.js (the focus
// helpers and constants); every release renames those files.
const {
  classNames,
  translate,
  getFocus,
  setFocus,
  findFirst,
  moveFocusTo,
  isMobileDevice,
  DISABLE_INTERACTION_ATTRIBUTE,
  FOCUS_CAPTURING_MODAL,
  FOCUS_CAPTURING_NON_MODAL,
} = await clientExports([
  "classNames",
  "translate",
  "getFocus",
  "setFocus",
  "findFirst",
  "moveFocusTo",
  "isMobileDevice",
  "DISABLE_INTERACTION_ATTRIBUTE",
  "FOCUS_CAPTURING_MODAL",
  "FOCUS_CAPTURING_NON_MODAL",
] as const);

export interface Region {
  start: string;
  end: string;
}

/** Modal and its helpers: from ModalContent's `style` constant to the end of `function Modal`. */
export const MODAL_REGION: Region = {
  start: 'const style={height:"100%",display:"flex",flexDirection:"column"},ModalContent=',
  end: "function LoginDialog(",
};

/** The underlay. */
export const OVERLAY_REGION: Region = { start: "function Overlay(", end: "let showReloadNotificationHandler" };

/** Browser/JS globals the extracted sources may use. */
export const GLOBALS: ReadonlySet<string> = new Set(["document", "window", "Math", "ResizeObserver", "Object", "Array", "undefined"]);

/** Every free identifier of the regions, bound to the install's real modules. */
export const DEPENDENCIES: Readonly<Record<string, unknown>> = {
  jsx,
  jsxs,
  Fragment,
  useRef: React.useRef,
  useState: React.useState,
  useCallback: React.useCallback,
  useEffect: React.useEffect,
  reactDomExports: ReactDom,
  classNames,
  translate,
  getFocus,
  setFocus,
  findFirst,
  moveFocusTo,
  isMobileDevice,
  DISABLE_INTERACTION_ATTRIBUTE,
  FOCUS_CAPTURING_MODAL,
  FOCUS_CAPTURING_NON_MODAL,
  observeFirstLoadDone: () => {
    throw new Error("modal oracle: observeFirstLoadDone reached — the oracle must not pass a `form`");
  },
};

/** The source of `region` in `text`; throws unless it occurs exactly once. */
export function sliceRegion(text: string, region: Region, file = "mendix/index.js"): string {
  const from = text.indexOf(region.start);
  const to = text.indexOf(region.end, from);
  if (from < 0 || to < 0 || text.indexOf(region.start, from + 1) >= 0) {
    throw new Error(`${file}: the source region (${region.start.slice(0, 40)}… → ${region.end}) was not found exactly once`);
  }
  return text.slice(from, to);
}

/** Evaluates a sliced region and returns its declaration named `exported`. */
export function evaluateRegion<T = ComponentType<Record<string, unknown>>>(source: string, exported: string): T {
  const names = Object.keys(DEPENDENCIES);
  const factory = new Function(...names, `"use strict";\n${source}\nreturn ${exported};`) as (...deps: unknown[]) => T;
  return factory(...names.map((n) => DEPENDENCIES[n]));
}
