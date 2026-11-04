/**
 * PopupMenu — the *Pop-up menu* pluggable widget (com.mendix.widget.web.popupmenu.PopupMenu), used
 * by the layouts' profile snippet (Titan_Theme.Snip_MyProfile.pop_upMenu1). Golden:
 * deployment/web/widgets/com/mendix/widget/web/popupmenu/PopupMenu.mjs.
 *
 * CLOSED, which is what every page shows until the trigger is clicked:
 *
 *   <div class="popupmenu mx-name-X {class}">
 *     <div class="popupmenu-trigger" data-state="closed" aria-expanded="false" aria-haspopup="dialog">{menuTrigger}</div>
 *   </div>
 *
 * OPEN (2026-09-17 — this is how you sign out, so it had to work). A click toggles the trigger's
 * `data-state` and renders the menu into a portal on `document.body`, where the widget's own
 * floating-ui portal puts it:
 *
 *   <div class="widget-popupmenu-root">
 *     <ul class="popupmenu-menu" [style]>
 *       <li class="popupmenu-custom-item">{content}</li>                     ← advanced mode
 *       <li class="popupmenu-basic-divider"></li>                            ← basic mode
 *       <li class="popupmenu-basic-item [popupmenu-basic-item-{style}]">{caption}</li>
 *
 * WHERE IT GOES is the MIRROR'S placement, not floating-ui's. The widget measures the trigger with
 * floating-ui and writes the result into the list's inline style; the mirror has no floating-ui, and
 * a list portaled to <body> with no position lands at the bottom of the page instead of under the
 * avatar. So the mirror measures the trigger and places the list under it, right-aligned and clamped
 * to the viewport — `position: "bottom"`'s shape, but the numbers are its own, and `position`'s other
 * values are not honoured. The hover trigger and the click-outside close are not reproduced: the
 * trigger toggles.
 *
 * The widget applies Style to the open menu list only, so a closed menu shows no Style.
 * `menuToggle` true would open the menu on load, so it is not accepted.
 *
 * Props are the widget's properties as compiled (the model keys of its XML).
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { joinClasses, useUniversal, type UniversalProps } from "../components/universal.ts";

export interface PopupMenuBasicItem {
  itemType: "item" | "divider";
  caption?: string;
  styleClass?: string;
  visible?: boolean | string;
  action?: unknown;
}

export interface PopupMenuCustomItem {
  /** The item's widgets. */
  content: ReactNode;
  visible?: boolean | string;
  action?: unknown;
}

export interface PopupMenuProps extends UniversalProps {
  /** *Advanced mode*: custom items (widgets) instead of basic items (captions). */
  advancedMode?: boolean;
  /** *Trigger* — the widgets that open the menu. */
  menuTrigger?: ReactNode;
  basicItems?: readonly PopupMenuBasicItem[];
  customItems?: readonly PopupMenuCustomItem[];
  /** *Open on*. */
  trigger?: "onclick" | "onhover";
  hoverCloseOn?: "onHoverLeave" | "onClickOutside";
  /** *Menu position*. */
  position?: "left" | "right" | "top" | "bottom";
  clippingStrategy?: "absolute" | "fixed";
  /** *Toggle menu* (preview). Only false: true opens the menu on load. */
  menuToggle?: false;
}

export function PopupMenu(props: PopupMenuProps): ReactNode {
  const u = useUniversal(props);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLDivElement | null>(null);
  const menu = useRef<HTMLUListElement | null>(null);
  // WHERE THE MENU GOES. floating-ui measures the trigger and writes the list's position into an
  // inline style; the mirror has no floating-ui, and a list portaled to <body> with no position at
  // all lands at the BOTTOM OF THE PAGE, nowhere near the avatar it belongs to. So the mirror
  // measures the trigger and places it itself — under it, right-aligned, clamped to the viewport,
  // which is `position: "bottom"`'s shape. The exact numbers are the mirror's, not floating-ui's.
  useLayoutEffect(() => {
    if (!open) return;
    const t = trigger.current?.getBoundingClientRect();
    const m = menu.current;
    if (!t || !m) return;
    m.style.position = "fixed";
    m.style.top = `${Math.round(t.bottom)}px`;
    m.style.left = `${Math.round(Math.max(8, Math.min(t.right - m.offsetWidth, (globalThis.innerWidth || 0) - m.offsetWidth - 8)))}px`;
  }, [open]);
  if (!u.visible) return null;
  const items = (props.customItems ?? []).filter((i) => i.visible !== false);
  const basic = props.basicItems ?? [];
  return (
    <div className={joinClasses("popupmenu", u.className)}>
      <div
        ref={trigger}
        className="popupmenu-trigger"
        data-state={open ? "open" : "closed"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => {
          // The widget stops the click here too, so opening the menu does not also click the page.
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {props.menuTrigger}
      </div>
      {open && globalThis.document
        ? createPortal(
            <div className="widget-popupmenu-root">
              <ul ref={menu} className="popupmenu-menu" style={props.style}>
                {items.length > 0
                  ? items.map((item, i) => (
                      <li key={i} className="popupmenu-custom-item">
                        {item.content}
                      </li>
                    ))
                  : basic.map((item, i) =>
                      item.itemType === "divider" ? (
                        <li key={i} className="popupmenu-basic-divider" />
                      ) : (
                        <li key={i} className={joinClasses("popupmenu-basic-item", item.styleClass && item.styleClass !== "defaultStyle" ? `popupmenu-basic-item-${item.styleClass.replace("Style", "")}` : undefined)}>
                          {item.caption ?? ""}
                        </li>
                      ),
                    )}
              </ul>
            </div>,
            globalThis.document.body,
          )
        : null}
    </div>
  );
}
