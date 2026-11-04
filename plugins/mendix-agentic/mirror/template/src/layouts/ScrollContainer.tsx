/**
 * ScrollContainer — Studio Pro *Scroll container* (Forms$ScrollContainer), the region frame every
 * Atlas/Titan layout is built on. Golden: mendix/widgets/web/ScrollContainer.js (+ Region.js).
 *
 * The four shapes, exactly as the real widget picks them (toggle mode "None" only — no layout in
 * this app uses a toggleable sidebar):
 *   no top, no bottom            → horizontal  (standalone)   left? center right?
 *   no left, no right            → vertical    (standalone)   top? middle bottom?
 *   layoutMode Headline          → vertical outer › middle › horizontal inner
 *   layoutMode Sidebar           → horizontal outer › center › vertical inner
 *
 *   <div class="mx-scrollcontainer mx-scrollcontainer-{vertical|horizontal} [mx-scrollcontainer-fixed] mx-name-X {class}"
 *        [style="--toggleable-sidebar-width: 0px"]  ← horizontal only
 *        [data-scrollcontainer-id="…"]>             ← horizontal (standalone/outer) and vertical outer
 *     <div class="mx-scrollcontainer-{top|middle|bottom|left|center|right} {region class}"
 *          [style="--sidebar-size: {size}"] [aria-hidden="false"  ← left/right only]>
 *       <div class="mx-scrollcontainer-wrapper [mx-scrollcontainer-nested]">…</div>
 *     </div>
 *   </div>
 *
 * Props use the model's names: `layoutMode` (Headline | Sidebar), `scrollBehavior` (PerRegion →
 * `mx-scrollcontainer-fixed`), the regions `top` / `bottom` / `left` / `right` (absent = not
 * enabled) and `centerRegion`, each with the region's Class, Style, `sizeMode` and `size`.
 * Verified model → compiled pairs (disk read of the last save, 2026-09-11):
 * Titan_Theme.Titan_TopBar_Layout.layoutContainer is Sidebar + PerRegion + Top(Auto) and compiles to
 * `layoutMode="sidebar" scrollPerRegion top.sizeMode "auto"`. "FullPage" → not fixed is inferred.
 *
 * `data-scrollcontainer-id`: the real value is the client's random `newId("scrollcontainer")`;
 * the mirror emits `scrollcontainer_mirror_{n}` (golden tests canonicalize it, see test/S3/env.tsx).
 */
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { joinClasses, useUniversal, type UniversalProps } from "../components/universal.ts";

export type ScrollContainerLayoutMode = "Headline" | "Sidebar";
export type ScrollBehavior = "PerRegion" | "FullPage";
export type RegionSizeMode = "Auto" | "Pixels" | "Percentage";

/** One enabled outer region (Forms$ScrollContainerRegion). */
export interface ScrollContainerRegion {
  /** The region's *Class*. */
  class?: string;
  /** The region's *Style*. */
  style?: CSSProperties;
  /** *Size mode*. Default "Auto" (→ `--sidebar-size: min-content`). */
  sizeMode?: RegionSizeMode;
  /** *Size* for Pixels / Percentage. */
  size?: number;
  /** *Toggle mode*. Only "None" is supported (the only value in this app). */
  toggleMode?: "None";
  children?: ReactNode;
}

/** The center region: no size, never toggleable. */
export interface ScrollContainerCenterRegion {
  class?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export interface ScrollContainerProps extends UniversalProps {
  /** *Layout mode*. Default "Headline". */
  layoutMode?: ScrollContainerLayoutMode;
  /** *Scroll behavior*. Default "PerRegion". */
  scrollBehavior?: ScrollBehavior;
  top?: ScrollContainerRegion;
  bottom?: ScrollContainerRegion;
  left?: ScrollContainerRegion;
  right?: ScrollContainerRegion;
  centerRegion: ScrollContainerCenterRegion;
}

let counter = 0;

function regionSize(region: ScrollContainerRegion): string {
  const mode = region.sizeMode ?? "Auto";
  if (mode === "Auto") return "min-content";
  return `${region.size ?? 0}${mode === "Percentage" ? "%" : "px"}`;
}

function checkToggle(name: string, region: ScrollContainerRegion | undefined): void {
  if (region?.toggleMode !== undefined && region.toggleMode !== "None") {
    throw new Error(`ScrollContainer "${name}": toggle mode "${region.toggleMode as string}" is not reproduced (only "None")`);
  }
}

interface RegionProps {
  name: "top" | "middle" | "bottom" | "left" | "center" | "right";
  class?: string;
  style?: CSSProperties;
  size?: string;
  ariaHidden?: boolean;
  nested?: boolean;
  children?: ReactNode;
}

/** ScrollContainerRegion.js, without the toggle branches. */
function Region(p: RegionProps): ReactNode {
  return (
    <div
      className={joinClasses(`mx-scrollcontainer-${p.name}`, p.class)}
      style={{ ...p.style, ...(p.size ? { "--sidebar-size": p.size } : {}) } as CSSProperties}
      aria-hidden={p.ariaHidden}
    >
      <div className={joinClasses("mx-scrollcontainer-wrapper", p.nested && "mx-scrollcontainer-nested")}>{p.children}</div>
    </div>
  );
}

type Kind = "standalone" | "outer" | "inner";

interface FrameProps {
  kind: Kind;
  fixed: boolean;
  className: string;
  style: CSSProperties | undefined;
  containerId?: string;
  props: ScrollContainerProps;
  children?: ReactNode;
}

function Horizontal({ kind, fixed, className, style, containerId, props, children }: FrameProps): ReactNode {
  const center = props.centerRegion;
  return (
    <div
      className={joinClasses("mx-scrollcontainer", "mx-scrollcontainer-horizontal", fixed && "mx-scrollcontainer-fixed", kind !== "inner" && className)}
      style={{ ...(kind !== "inner" ? style : undefined), "--toggleable-sidebar-width": "0px" } as CSSProperties}
      data-scrollcontainer-id={kind !== "inner" ? containerId : undefined}
    >
      {props.left ? (
        <Region name="left" class={props.left.class} style={props.left.style} size={regionSize(props.left)} ariaHidden={false}>
          {props.left.children}
        </Region>
      ) : null}
      <Region
        name="center"
        nested={kind === "outer"}
        class={kind !== "outer" ? center.class : undefined}
        style={kind !== "outer" ? center.style : undefined}
      >
        {children ?? center.children}
      </Region>
      {props.right ? (
        <Region name="right" class={props.right.class} style={props.right.style} size={regionSize(props.right)} ariaHidden={false}>
          {props.right.children}
        </Region>
      ) : null}
    </div>
  );
}

function Vertical({ kind, fixed, className, style, containerId, props, children }: FrameProps): ReactNode {
  const center = props.centerRegion;
  return (
    <div
      className={joinClasses("mx-scrollcontainer", "mx-scrollcontainer-vertical", fixed && "mx-scrollcontainer-fixed", kind !== "inner" && className)}
      style={{ ...(kind !== "inner" ? style : undefined) }}
      data-scrollcontainer-id={containerId}
    >
      {props.top ? (
        <Region name="top" class={props.top.class} style={props.top.style} size={regionSize(props.top)}>
          {props.top.children}
        </Region>
      ) : null}
      <Region
        name="middle"
        nested={kind === "outer"}
        class={kind !== "outer" ? center.class : undefined}
        style={kind !== "outer" ? center.style : undefined}
      >
        {children ?? center.children}
      </Region>
      {props.bottom ? (
        <Region name="bottom" class={props.bottom.class} style={props.bottom.style} size={regionSize(props.bottom)}>
          {props.bottom.children}
        </Region>
      ) : null}
    </div>
  );
}

export function ScrollContainer(props: ScrollContainerProps): ReactNode {
  const u = useUniversal(props);
  const containerId = useMemo(() => `scrollcontainer_mirror_${counter++}`, []);
  if (!u.visible) return null;
  for (const side of ["top", "bottom", "left", "right"] as const) checkToggle(props.name, props[side]);

  const fixed = (props.scrollBehavior ?? "PerRegion") === "PerRegion";
  const base = { fixed, className: u.className, style: u.style, props };
  if (!props.top && !props.bottom) return <Horizontal kind="standalone" containerId={containerId} {...base} />;
  if (!props.left && !props.right) return <Vertical kind="standalone" {...base} />;
  if ((props.layoutMode ?? "Headline") === "Headline") {
    return (
      <Vertical kind="outer" containerId={containerId} {...base}>
        <Horizontal kind="inner" containerId={containerId} {...base} />
      </Vertical>
    );
  }
  return (
    <Horizontal kind="outer" containerId={containerId} {...base}>
      <Vertical kind="inner" {...base} />
    </Horizontal>
  );
}
