/**
 * ScrollContainer — Studio Pro *Scroll container* (Forms$ScrollContainer), the region frame every
 * Atlas layout is built on. Golden: mendix/widgets/web/ScrollContainer.js (+ Region.js).
 *
 * The four shapes, exactly as the real widget picks them (a left or right region may be a
 * toggleable sidebar — see TOGGLEABLE SIDEBAR below):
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
 * Verified model → compiled pairs (disk read of the last save, 2026-09-11, 11.12.2): a top-bar
 * layout's layoutContainer that is Sidebar + PerRegion + Top(Auto) compiles to
 * `layoutMode="sidebar" scrollPerRegion top.sizeMode "auto"`. "FullPage" → not fixed is inferred.
 *
 * `data-scrollcontainer-id`: the real value is the client's random `newId("scrollcontainer")`;
 * the mirror emits `scrollcontainer_mirror_{n}` (golden tests canonicalize it, see test/S3/env.tsx).
 */
import { createContext, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { joinClasses, useUniversal, type UniversalProps } from "../components/universal.ts";
import { MIRROR_SETTINGS, versionAtLeast } from "../model/mendix-version.ts";

export type ScrollContainerLayoutMode = "Headline" | "Sidebar";
export type ScrollBehavior = "PerRegion" | "FullPage";
export type RegionSizeMode = "Auto" | "Pixels" | "Percentage";
export type ToggleMode = "None" | "Slide" | "Push" | "Shrink";

/**
 * TOGGLEABLE SIDEBAR (deployment/web/dist/chunks/ScrollContainer-*.js, measured on 11.12.0). A left
 * or right region with a toggle mode other than None makes the outer horizontal frame carry
 * `mx-scrollcontainer-{slide|push|shrink}` (+ `mx-scrollcontainer-open` while open) and
 * `--toggleable-sidebar-width`; the region gets `id="{containerId}-toggleable"` and
 * `mx-scrollcontainer-toggleable`. A SidebarToggle button (./SidebarToggle.tsx) anywhere below
 * reaches the state through this context. Open state is React state, as in the client; a click
 * outside a Slide / Push sidebar closes it, and so does Escape.
 *
 * Measured on 11.12.x only: on 11.15 a toggle mode other than None is still refused until the
 * 11.15 client's classes and behaviour are rechecked (`TOGGLE_MEASURED`).
 */
export interface SidebarToggleState {
  scrollcontainerId: string;
  toggleStatus: boolean;
  toggleAction: () => void;
  setToggleButtonID: (id: string) => void;
  resetSidebar: () => void;
}
export const SidebarToggleContext = createContext<SidebarToggleState>({
  scrollcontainerId: "",
  toggleStatus: false,
  toggleAction: () => {},
  setToggleButtonID: () => {},
  resetSidebar: () => {},
});

/** The toggleable sidebar is reproduced from the 11.12 client; 11.15 refuses it until rechecked. */
const TOGGLE_MEASURED = !versionAtLeast(MIRROR_SETTINGS.mendixVersion, "11.15.0");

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
  /** *Toggle mode*. Default "None". Slide / Push / Shrink make the region a toggleable sidebar. */
  toggleMode?: ToggleMode;
  /** *Initially open* (toggleable sidebars only). Default false. */
  initiallyOpen?: boolean;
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

const isToggleable = (region: ScrollContainerRegion): boolean => (region.toggleMode ?? "None") !== "None";

function checkToggle(name: string, region: ScrollContainerRegion | undefined): void {
  if (region === undefined || !isToggleable(region)) return;
  if (!TOGGLE_MEASURED) {
    throw new Error(`ScrollContainer "${name}": toggle mode "${region.toggleMode as string}" is reproduced from the 11.12 client only (measured on 11.12.x); recheck it on ${MIRROR_SETTINGS.mendixVersion}`);
  }
  if (region.toggleMode !== "Slide" && region.toggleMode !== "Push" && region.toggleMode !== "Shrink") {
    throw new Error(`ScrollContainer "${name}": toggle mode "${region.toggleMode as string}" is not reproduced`);
  }
}

interface RegionProps {
  name: "top" | "middle" | "bottom" | "left" | "center" | "right";
  class?: string;
  style?: CSSProperties;
  size?: string;
  ariaHidden?: boolean;
  nested?: boolean;
  id?: string;
  canToggle?: boolean;
  inert?: boolean;
  dataFocusIndex?: number;
  ref?: Ref<HTMLDivElement>;
  children?: ReactNode;
}

/** ScrollContainerRegion.js. */
function Region(p: RegionProps): ReactNode {
  return (
    <div
      id={p.id}
      className={joinClasses(`mx-scrollcontainer-${p.name}`, p.class, p.canToggle && "mx-scrollcontainer-toggleable")}
      inert={p.inert || undefined}
      style={{ ...p.style, ...(p.size ? { "--sidebar-size": p.size } : {}) } as CSSProperties}
      ref={p.ref}
      aria-hidden={p.ariaHidden}
      data-focusindex={p.dataFocusIndex}
    >
      <div className={joinClasses("mx-scrollcontainer-wrapper", p.nested && "mx-scrollcontainer-nested")}>{p.children}</div>
    </div>
  );
}

type Kind = "standalone" | "outer" | "inner";

/** What the outer frame knows about its toggleable sidebar (mode "None": there is none). */
interface SidebarFrame {
  mode: ToggleMode;
  size: string;
  open: boolean;
  toggle: (open: boolean) => void;
  buttonId: string;
}

interface FrameProps {
  kind: Kind;
  fixed: boolean;
  className: string;
  style: CSSProperties | undefined;
  containerId?: string;
  props: ScrollContainerProps;
  sidebar: SidebarFrame;
  children?: ReactNode;
}

function Horizontal({ kind, fixed, className, style, containerId, props, sidebar, children }: FrameProps): ReactNode {
  const center = props.centerRegion;
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);
  const { mode, open, toggle, buttonId } = sidebar;
  const sliding = mode === "Slide" || mode === "Push";
  const onClick = useCallback(
    (e: { target: EventTarget }) => {
      if (open && !sidebarRef.current?.contains(e.target as Node)) toggle(false);
    },
    [open, toggle],
  );
  // A sidebar shrunk to nothing is hidden from the keyboard and the reader; focus inside it goes
  // back to its toggle button, as in the client.
  useEffect(() => {
    const el = sidebarRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === 0) {
        setHidden(true);
        if (el.contains(document.activeElement)) document.querySelector<HTMLElement>(`[data-button-id="${buttonId}"]`)?.focus();
      } else setHidden(false);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [buttonId]);
  useEffect(() => {
    if (!open) return undefined;
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggle(false);
    };
    document.addEventListener("keyup", onKeyUp);
    return () => document.removeEventListener("keyup", onKeyUp);
  }, [open, toggle]);
  const side = (name: "left" | "right", region: ScrollContainerRegion) => {
    const canToggle = isToggleable(region);
    return (
      <Region
        name={name}
        id={canToggle && containerId ? `${containerId}-toggleable` : undefined}
        class={region.class}
        style={region.style}
        size={regionSize(region)}
        canToggle={canToggle}
        ref={canToggle ? sidebarRef : undefined}
        ariaHidden={canToggle ? hidden : false}
        dataFocusIndex={canToggle && hidden ? -1 : undefined}
      >
        {region.children}
      </Region>
    );
  };
  return (
    <div
      className={joinClasses(
        "mx-scrollcontainer",
        "mx-scrollcontainer-horizontal",
        fixed && "mx-scrollcontainer-fixed",
        open && "mx-scrollcontainer-open",
        mode !== "None" && `mx-scrollcontainer-${mode.toLowerCase()}`,
        kind !== "inner" && className,
      )}
      style={{ ...(kind !== "inner" ? style : undefined), "--toggleable-sidebar-width": sidebar.size } as CSSProperties}
      onClick={sliding ? onClick : undefined}
      data-scrollcontainer-id={kind !== "inner" ? containerId : undefined}
    >
      {props.left ? side("left", props.left) : null}
      <Region
        name="center"
        nested={kind === "outer"}
        inert={open && sliding}
        class={kind !== "outer" ? center.class : undefined}
        style={kind !== "outer" ? center.style : undefined}
      >
        {children ?? center.children}
      </Region>
      {props.right ? side("right", props.right) : null}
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
  // The toggleable region (left wins over right, as the client picks it).
  const region = [props.left, props.right].find((r): r is ScrollContainerRegion => r !== undefined && isToggleable(r));
  const mode: ToggleMode = region?.toggleMode ?? "None";
  const initiallyOpen = region?.initiallyOpen ?? false;
  const [open, setOpen] = useState(initiallyOpen);
  const [buttonId, setButtonId] = useState("");
  const state = useMemo<SidebarToggleState>(
    () => ({
      scrollcontainerId: containerId,
      toggleStatus: open,
      toggleAction: () => setOpen((o) => !o),
      setToggleButtonID: setButtonId,
      resetSidebar: () => {
        if (mode === "Push" || mode === "Slide") setOpen(initiallyOpen);
      },
    }),
    [containerId, open, mode, initiallyOpen],
  );
  if (!u.visible) return null;
  for (const side of ["top", "bottom", "left", "right"] as const) checkToggle(props.name, props[side]);

  const fixed = (props.scrollBehavior ?? "PerRegion") === "PerRegion";
  const sidebar: SidebarFrame = { mode, size: region ? regionSize(region) : "0px", open, toggle: setOpen, buttonId };
  const base = { fixed, className: u.className, style: u.style, props, sidebar };
  let body: ReactNode;
  if (!props.top && !props.bottom) body = <Horizontal kind="standalone" containerId={containerId} {...base} />;
  else if (!props.left && !props.right) body = <Vertical kind="standalone" {...base} />;
  else if ((props.layoutMode ?? "Headline") === "Headline") {
    body = (
      <Vertical kind="outer" containerId={containerId} {...base}>
        <Horizontal kind="inner" containerId={containerId} {...base} />
      </Vertical>
    );
  } else {
    body = (
      <Horizontal kind="outer" containerId={containerId} {...base}>
        <Vertical kind="inner" {...base} />
      </Horizontal>
    );
  }
  return mode === "None" ? body : <SidebarToggleContext.Provider value={state}>{body}</SidebarToggleContext.Provider>;
}
