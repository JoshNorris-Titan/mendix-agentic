/**
 * PopupWindow — the runtime's popup window, which the CLIENT wraps around a page opened in a popup
 * (not the layout, and not a widget). Read from the client, Mendix 11.12.2: `Popups`, `Modal`,
 * `ModalHeader`, `ModalContent`, `ModalResizer` and `Overlay` in deployment/web/dist/chunks/
 * index-*.js (the same code as the install's mendix/index.js). Golden: the install's own `Modal`,
 * evaluated from its source (test/S3/oracles/modal.ts).
 *
 *   <body> …
 *     <div id="mxui_widget_Window_0" class="modal-dialog {page classes} mx-window mx-window-active"
 *          style="z-index: 102; top: {T}px; left: {L}px;" role="dialog" data-focus-capturing="modal"
 *          aria-modal="true" aria-labelledby="…_caption" aria-describedby="…_content" tabindex="-1">
 *       <div class="modal-content mx-window-content" style="height: 100%; display: flex; flex-direction: column;">
 *         <div class="modal-header mx-window-header" style="user-select: none; flex: 0 0 auto;">
 *           <button type="button" class="close" title="close" aria-label="close">×</button>
 *           <h4 id="…_caption" class="">{title}</h4>     ← 11.15+: <h4 id="…_caption" role="heading" aria-level="2" class="">
 *         </div>
 *         <div id="…_content" class="modal-body mx-window-body" style="flex: 1 1 auto;">{the layout's content}</div>
 *       </div>
 *       <div role="button" data-testid="resize-north" class="mx-resizer mx-resizer-n" style="user-select: none;"></div> ×8  ← resizable
 *     </div>
 *     <div class="mx-underlay" style="z-index: 101;"></div>                                                      ← modal only
 *
 * - There is NO `.mx-page` in a popup: the client's `Page` (`div.mx-page`) wraps content pages
 *   only; a popup's page classes and style go on `.modal-dialog`, and the layout's content sits
 *   directly in `.mx-window-body`.
 * - Both elements are portalled into document.body (the client's popupContainerNode). The
 *   underlay comes AFTER the window: the client adds it in a later commit (Popups reports
 *   `hasModal` from an effect; App then mounts `Overlay`), so it is appended behind it.
 * - Size: the opener's `openPage` config carries `width` / `height` / `resizable` (from the
 *   page's pop-up settings; not in pg_read_page output). Width/height ≤ 0 or absent → no inline
 *   size, so the theme's `.mx-window { width: 600px }` and the content's height apply.
 * - Placement is reproduced exactly: on mount the window measures itself, then sits at
 *   `top = max(20, 0.7 × (innerHeight/2 − h/2))`, `left = max(20, innerWidth/2 − w/2)`, clamped to
 *   the viewport (the client's handleFinishOpening / adjustSizeToLimits / getValidPosition), and
 *   is kept inside the viewport by a ResizeObserver and on window resize, as the client does.
 *   Until then it is `transform: scale(0)`, `pointer-events: none`, `aria-hidden="true"`.
 *
 * Not reproduced (behaviour): dragging, resizing (the handles render, inert), double-click
 * fullscreen, Esc / close, focus management beyond focusing the window once shown, and stacking
 * of several popups (the window is always the first one: `mxui_widget_Window_0`, z-index 102).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { systemText } from "../components/systemTexts.ts";
import { joinClasses } from "../components/universal.ts";
import { MIRROR_SETTINGS, versionAtLeast } from "../model/mendix-version.ts";

/**
 * From Mendix 11.15.0 the client's ModalHeader gives the title `role: "heading", "aria-level": 2`
 * (read in each install's mendix/index.js: absent on 11.12.2 and 11.12.6, present on 11.15.0;
 * SPB-174). Read at render, so Node code that loads the config after importing this still sees it.
 */
const titleHeadingRole = (): { role?: "heading"; "aria-level"?: number } =>
  versionAtLeast(MIRROR_SETTINGS.mendixVersion, "11.15.0") ? { role: "heading", "aria-level": 2 } : {};

/** The client's id for the first popup it opens (`"mxui_widget_Window_" + popupIndex++`). */
export const FIRST_WINDOW_ID = "mxui_widget_Window_0";
/** z-index of the first popup (`100 + 2 × (stack position + 1)`) and of its underlay (`100 + 2 × 1 − 1`). */
export const FIRST_WINDOW_Z_INDEX = 102;
export const FIRST_UNDERLAY_Z_INDEX = 101;

const RESIZERS = [
  ["NORTH", "mx-resizer-n"],
  ["EAST", "mx-resizer-e"],
  ["SOUTH", "mx-resizer-s"],
  ["WEST", "mx-resizer-w"],
  ["NORTHEAST", "mx-resizer-ne"],
  ["SOUTHEAST", "mx-resizer-se"],
  ["SOUTHWEST", "mx-resizer-sw"],
  ["NORTHWEST", "mx-resizer-nw"],
] as const;

interface Placement {
  width?: number;
  height?: number;
  top: number;
  left: number;
}

// The client's placement helpers, verbatim in behaviour.
const getMaxHeight = () => window.innerHeight - 40;
const getMaxWidth = () => window.innerWidth - 40;
const getDefaultTop = (height: number) => Math.max(20, 0.7 * (window.innerHeight / 2 - height / 2));
const getDefaultLeft = (width: number) => Math.max(20, window.innerWidth / 2 - width / 2);

function getValidPosition(modal: Placement): { top: number; left: number } {
  let { left, top } = modal;
  const { width, height } = modal;
  if (!width || !height) return { left, top };
  const exceedsLimitLeft = modal.left < 20,
    exceedsLimitTop = modal.top < 20,
    exceedsLimitRight = modal.left + width > window.innerWidth - 20,
    exceedsLimitBottom = modal.top + height > window.innerHeight - 20,
    exceedsMaxWidth = window.innerWidth - 20 < width,
    exceedsMaxHeight = window.innerHeight - 20 < height;
  if (exceedsLimitLeft || exceedsMaxWidth) left = 20;
  else if (exceedsLimitRight) left = window.innerWidth - width - 20;
  if (exceedsLimitTop || exceedsMaxHeight) top = 20;
  else if (exceedsLimitBottom) top = window.innerHeight - height - 20;
  return { top, left };
}

function adjustSizeToLimits(state: Placement, minWidth = 300, minHeight = 200): Placement {
  const next = { ...state };
  const maxWidth = getMaxWidth(),
    maxHeight = getMaxHeight();
  if (next.height) next.height = next.height > maxHeight ? maxHeight : next.height < minHeight ? minHeight : next.height;
  if (next.width) next.width = next.width > maxWidth ? maxWidth : next.width < minWidth ? minWidth : next.width;
  const position = next.width && next.height ? getValidPosition(next) : { top: next.top, left: next.left };
  return { ...next, ...position };
}

export interface PopupWindowProps {
  /** The window caption: the page's *Title*. */
  title: string;
  /** The page's classes (layout Class + page Class) — on `.modal-dialog`. */
  classes?: string;
  /** The page's Style — on `.modal-dialog`. */
  style?: CSSProperties;
  /** Pop-up width in px; ≤ 0 or absent = auto (the theme's 600px). */
  width?: number;
  /** Pop-up height in px; ≤ 0 or absent = auto (content height). */
  height?: number;
  /** Pop-up resizable: renders the eight resize handles. */
  resizable?: boolean;
  /** "modal" (the opener's location; default) adds the underlay and `aria-modal="true"`; "popup" does not. */
  location?: "modal" | "popup";
  /** Where the window and underlay go. Default document.body (as the client); `null` renders in place. */
  portalTarget?: Element | null;
  children?: ReactNode;
}

export function PopupWindow(props: PopupWindowProps): ReactNode {
  const widgetId = FIRST_WINDOW_ID;
  const initWidth = props.width && props.width > 0 ? props.width : undefined;
  const initHeight = props.height && props.height > 0 ? props.height : undefined;
  const initOffset = 0;
  const isModal = (props.location ?? "modal") === "modal";
  const zIndex = FIRST_WINDOW_Z_INDEX;

  const modalRef = useRef<HTMLDivElement>(null);
  const lastManual = useRef<Placement | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const [state, setState] = useState<Placement>({ width: initWidth, height: initHeight, top: 0, left: 0 });
  const [minWidth, setMinWidth] = useState(300);
  const [minHeight, setMinHeight] = useState(200);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function onWindowResize() {
      observer.current?.disconnect();
      if (modalRef.current && lastManual.current) {
        const { width, height } = modalRef.current.getBoundingClientRect();
        if (!(lastManual.current.width && lastManual.current.height)) lastManual.current = { ...lastManual.current, width, height };
        setState(adjustSizeToLimits(lastManual.current, minWidth, minHeight));
      }
    }
    window.addEventListener("resize", onWindowResize);
    return () => window.removeEventListener("resize", onWindowResize);
  }, [minWidth, minHeight]);

  useEffect(() => {
    const obs = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        if (!modalRef.current || !lastManual.current) return;
        const maxHeight = getMaxHeight();
        const rect = modalRef.current.getBoundingClientRect();
        if (rect.height + rect.top - 20 > maxHeight) {
          let next: Placement;
          if (rect.height < maxHeight) next = { ...lastManual.current, top: maxHeight - rect.height + 20 + initOffset };
          else {
            obs.disconnect();
            next = { ...lastManual.current, top: 20, height: maxHeight };
          }
          lastManual.current = next;
          setState(next);
        }
      });
    });
    observer.current = obs;
    if (modalRef.current) obs.observe(modalRef.current);
    return () => obs.disconnect();
  }, [initOffset]);

  const setMinSize = useCallback(() => {
    const node = modalRef.current;
    if (!node) return;
    const borders = { x: node.offsetWidth - node.clientWidth, y: node.offsetHeight - node.clientHeight };
    const fullWidth = node.clientWidth + borders.x,
      fullHeight = node.clientHeight + borders.y;
    setMinWidth(fullWidth > 300 + borders.x ? 300 + borders.x : fullWidth);
    setMinHeight(fullHeight > 200 + borders.y ? 200 + borders.y : fullHeight);
  }, []);

  useEffect(() => {
    if (ready) modalRef.current?.focus();
  }, [ready]);

  useEffect(() => {
    if (!modalRef.current || (lastManual.current && initOffset === 0)) return;
    const height = initHeight ?? modalRef.current.offsetHeight;
    const width = initWidth ?? modalRef.current.offsetWidth;
    setMinSize();
    lastManual.current = { height: initHeight, width: initWidth, top: getDefaultTop(height) + initOffset, left: getDefaultLeft(width) + initOffset };
    if (height > getMaxHeight() || width > getMaxWidth()) {
      lastManual.current = adjustSizeToLimits({ ...lastManual.current, height, width });
    } else if (lastManual.current.left > getMaxWidth() - width - 20 || lastManual.current.top > getMaxHeight() - height - 20) {
      lastManual.current = {
        ...getValidPosition({ ...lastManual.current, height, width }),
        width: lastManual.current.width,
        height: lastManual.current.height,
      };
    }
    setState(lastManual.current);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initOffset]);

  const captionId = `${widgetId}_caption`;
  const contentId = `${widgetId}_content`;
  const pageStyle = props.style;
  const close = systemText("mxui.widget.Window.close");

  const windowElement = (
    <div
      ref={modalRef}
      id={widgetId}
      className={joinClasses("modal-dialog", props.classes, "mx-window", "mx-window-active")}
      style={{
        width: state.width,
        height: state.height,
        zIndex,
        ...pageStyle,
        ...(ready ? {} : { transform: pageStyle?.transform ? `${pageStyle.transform} scale(0)` : "scale(0)", pointerEvents: "none" }),
        top: state.top,
        left: state.left,
      }}
      role="dialog"
      data-focus-capturing={isModal ? "modal" : "non-modal"}
      aria-modal={isModal}
      aria-labelledby={captionId}
      aria-describedby={contentId}
      aria-hidden={!ready || undefined}
      tabIndex={-1}
    >
      <div className="modal-content mx-window-content" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <div className="modal-header mx-window-header" style={{ userSelect: "none", flex: "0 0 auto" }}>
          <button type="button" className="close" title={close} aria-label={close}>
            {"×"}
          </button>
          <h4 id={captionId} {...titleHeadingRole()} className="">
            {props.title}
          </h4>
        </div>
        <div id={contentId} className="modal-body mx-window-body" style={{ flex: "1 1 auto" }}>
          {props.children}
        </div>
      </div>
      {props.resizable
        ? RESIZERS.map(([mode, cls]) => (
            <div key={mode} role="button" data-testid={`resize-${mode.toLowerCase()}`} className={`mx-resizer ${cls}`} style={{ userSelect: "none" }} />
          ))
        : null}
    </div>
  );
  const underlay = isModal ? <div className="mx-underlay" style={{ zIndex: FIRST_UNDERLAY_Z_INDEX }} /> : null;

  const target = props.portalTarget === undefined ? document.body : props.portalTarget;
  if (!target) {
    return (
      <>
        {windowElement}
        {underlay}
      </>
    );
  }
  return (
    <>
      {createPortal(windowElement, target)}
      {underlay ? createPortal(underlay, target) : null}
    </>
  );
}
