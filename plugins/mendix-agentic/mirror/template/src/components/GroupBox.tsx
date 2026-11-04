/**
 * GroupBox — Studio Pro *Group box* (Pages$GroupBox). Read from the client
 * (mendix/widgets/web/GroupBox.js, compiled as deployment/web/dist/chunks/GroupBox-*.js; the client's widget code is the same on 11.12.2 and 11.15.0 apart from its chunk names):
 *
 *   <div class="mx-groupbox [mx-groupbox-collapsible] [collapsed] mx-name-X {class}" data-focusindex="0">
 *     <{h1–h6|div} id="{id}_header" class="mx-groupbox-header"                       ← only with a caption
 *         [role="button" tabindex="0" aria-expanded aria-controls="{id}_body"]>     ← collapsible only
 *       [<i class="mx-icon-filled mx-groupbox-collapse-icon mx-icon-substract|mx-icon-add"></i>]
 *       {caption, or U+00A0 when empty (InlineText)}
 *     </…>
 *     <div id="{id}_body" class="mx-groupbox-body" role="region" aria-labelledby="{id}_header"
 *          [data-focusindex="0"]>{content}</div>                                  ← data-focusindex: caption + collapsible
 *   </div>
 *
 * Model → compiled (measured on 11.12.2, 4 compiled group boxes): `collapsible` YesInitiallyExpanded → "notInitially",
 * YesInitiallyCollapsed → "yes" (starts collapsed), No → "no"; `headerMode` H4 → `h4` (lower-cased).
 * Clicking the header toggles it. The real widget keeps the state per session (usePersistentState);
 * the mirror keeps it per render. Not verified: the compiled form of a group box with an EMPTY caption
 * (none was seen) — the mirror then renders no header.
 */
import { createElement, useState, type ReactNode } from "react";
import { useCaptionResolver, type Caption } from "./caption.ts";
import { joinClasses, useElementId, useUniversal, type UniversalProps } from "./universal.ts";

export type GroupBoxCollapsible = "YesInitiallyExpanded" | "YesInitiallyCollapsed" | "No";
export type GroupBoxHeaderMode = "Div" | "H1" | "H2" | "H3" | "H4" | "H5" | "H6";

export interface GroupBoxProps extends UniversalProps {
  /** *Caption* (model `ct:captionTemplate`). */
  caption?: Caption;
  /** *Collapsible*. Default YesInitiallyExpanded (Studio Pro's default). */
  collapsible?: GroupBoxCollapsible;
  /** *Header mode*. Default H2. */
  headerMode?: GroupBoxHeaderMode;
  /** *Tab index*. */
  tabIndex?: number;
  children?: ReactNode;
}

export function GroupBox(props: GroupBoxProps): ReactNode {
  const u = useUniversal(props, "GroupBox");
  const id = useElementId(u.widget);
  const resolveCaption = useCaptionResolver();
  const collapsibleMode = props.collapsible ?? "YesInitiallyExpanded";
  const collapsible = collapsibleMode !== "No";
  const [collapsed, setCollapsed] = useState(collapsibleMode === "YesInitiallyCollapsed");
  if (!u.visible) return null;
  const header = props.caption !== undefined ? (resolveCaption(props.caption, u.widget, u.scope) ?? "") : "";
  const hasHeader = header.length > 0;
  const bodyId = `${id}_body`;
  const headerId = `${id}_header`;
  const toggle = () => setCollapsed(!collapsed);
  return (
    <div
      className={joinClasses("mx-groupbox", collapsible && "mx-groupbox-collapsible", collapsed && "collapsed", u.className)}
      data-focusindex={props.tabIndex ?? 0}
      style={u.style}
    >
      {hasHeader &&
        createElement(
          (props.headerMode ?? "H2").toLowerCase(),
          {
            id: headerId,
            className: "mx-groupbox-header",
            ...(collapsible
              ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-expanded": !collapsed,
                  "aria-controls": bodyId,
                  onClick: toggle,
                  onKeyDown: (e: { key: string }) => {
                    if (e.key === "Enter" || e.key === " ") toggle();
                  },
                }
              : {}),
          },
          collapsible ? <i className={joinClasses("mx-icon-filled mx-groupbox-collapse-icon", collapsed ? "mx-icon-add" : "mx-icon-substract")} /> : null,
          header,
        )}
      <div id={bodyId} className="mx-groupbox-body" role="region" aria-labelledby={headerId} {...(hasHeader && collapsible ? { "data-focusindex": "0" } : {})}>
        {props.children}
      </div>
    </div>
  );
}
