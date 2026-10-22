/**
 * Container — Studio Pro *Container* (Pages$DivContainer). Contract §2 (tier 0):
 *   <{render mode} class="mx-name-X {class}" [role="button" tabindex="0"] [aria-hidden="true"]>…</…>
 * Adds no class of its own. Golden: mendix/widgets/web/Container.js.
 *
 * Props use the model's names and values:
 * - `renderMode` is the model's enumeration (Div, Section, Article, Header, Footer, Main, Nav,
 *   Aside, Hgroup, Address), emitted lower-cased. Only "Div" occurs in the app: all 2,143
 *   compiled Containers (pages and layouts) pass `renderMode="div"`, and 1,397 of them pair by
 *   name with model JSON `"renderMode": "Div"`. The lower-casing of the other nine is inferred.
 *   A Container can never be a span, a p or a heading — those are Text widgets.
 * - `onClickAction` (the model's action JSON) makes the container clickable: `role="button"`,
 *   `tabindex` (the widget's, default 0). Only when the action can execute
 *   (DataResolver.canExecute) — the real Container checks `onClick.canExecute` too. A click runs it
 *   (M5 P1, DataResolver.execute); the handler adds nothing to the markup.
 * - `screenReaderHidden` → `aria-hidden="true"`. Every compiled Container passes
 *   `ariaHidden={false}`; the true case is inferred from the prop name and Container.js.
 */
import { createElement, type ReactNode } from "react";
import { useDataResolver, type ModelJson } from "../context.ts";
import { useUniversal, type UniversalProps } from "./universal.ts";

/** Studio Pro *Render mode* for a Container (ContainerRenderMode). */
export type ContainerRenderMode = "Div" | "Section" | "Article" | "Header" | "Footer" | "Main" | "Nav" | "Aside" | "Hgroup" | "Address";

/** An action, kept as opaque model JSON (`true` when only its presence matters). */
export type OpaqueAction = ModelJson | true;

export interface ContainerProps extends UniversalProps {
  /** *Render mode*. Default "Div". */
  renderMode?: ContainerRenderMode;
  /** *On click* action (model `onClickAction`). An executable action makes the container clickable. */
  onClickAction?: OpaqueAction;
  /** *Tab index*; rendered only when clickable (default 0), as the real widget does. */
  tabIndex?: number;
  /** *Hide for screen readers* (model `screenReaderHidden`). */
  screenReaderHidden?: boolean;
  children?: ReactNode;
}

/** Props renamed to their model names; passing the old name throws instead of being ignored. */
const RENAMED: Readonly<Record<string, string>> = { onClick: "onClickAction", ariaHidden: "screenReaderHidden" };

export function Container(props: ContainerProps): ReactNode {
  for (const old of Object.keys(RENAMED)) {
    if (old in props) throw new Error(`Container "${props.name}": prop "${old}" is now "${RENAMED[old]}" (the model's name)`);
  }
  const u = useUniversal(props, "DivContainer");
  const resolver = useDataResolver();
  if (!u.visible) return null;
  const clickable =
    props.onClickAction !== undefined && resolver.canExecute({ action: props.onClickAction, widget: u.widget, scope: u.scope, property: "onClick" });
  const action = props.onClickAction;
  return createElement(
    (props.renderMode ?? "Div").toLowerCase(),
    {
      className: u.className,
      style: u.style,
      ...(clickable && action !== undefined
        ? { tabIndex: props.tabIndex ?? 0, role: "button", onClick: () => resolver.execute({ action, widget: u.widget, scope: u.scope, property: "onClick" }) }
        : {}),
      ...(props.screenReaderHidden ? { "aria-hidden": true } : {}),
    },
    props.children,
  );
}
