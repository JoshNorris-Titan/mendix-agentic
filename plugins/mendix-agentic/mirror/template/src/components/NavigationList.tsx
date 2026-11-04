/**
 * NavigationList — Studio Pro *Navigation list* (Pages$NavigationList). Read from the client
 * (mendix/widgets/web/NavigationList.js, compiled as deployment/web/dist/chunks/NavigationList-*.js;
 * the client's widget code is the same on 11.12.2 and 11.15.0 apart from its chunk names):
 *
 *   <ul class="mx-list mx-navigationlist mx-name-X {class}" style={style}>
 *     <li class="{item class} mx-navigationlist-item [active]" style={item style} [role="button"]
 *         data-roving-tabindex="" tabindex="0|-1">{item widgets}</li>        ← per visible item
 *   </ul>
 *
 * - An item with an action has `role="button"`; clicking it marks it active and runs the action.
 * - `data-roving-tabindex` / `tabindex` are written by the client's roving tab index after mount
 *   (UpDown keys): the first item gets 0, the rest -1, as on TabContainer.
 * - Item VISIBILITY is compiled from the target page's security (`_hasSomeRole(...)`, seen on a
 *   menu snippet) and is not in the model JSON; the mirror shows every item (no role filter).
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import { useDataResolver, type ModelJson } from "../context.ts";
import type { DesignProperties } from "./designProperties.ts";
import { joinClasses, resolveNonWidgetDesign, useUniversal, type UniversalProps } from "./universal.ts";

export interface NavigationListItemSpec {
  class?: string;
  style?: CSSProperties;
  designProperties?: DesignProperties;
  /** *On click* — the model's action JSON. */
  action?: ModelJson;
  children?: ReactNode;
}

export interface NavigationListProps extends UniversalProps {
  items?: readonly NavigationListItemSpec[];
  tabIndex?: number;
}

export function NavigationList(props: NavigationListProps): ReactNode {
  const u = useUniversal(props, "NavigationList");
  const resolver = useDataResolver();
  const [active, setActive] = useState<number | undefined>(undefined);
  if (!u.visible) return null;
  const items = props.items ?? [];
  return (
    <ul className={joinClasses("mx-list mx-navigationlist", u.className)} style={u.style}>
      {items.map((item, i) => {
        const design = resolveNonWidgetDesign(item, "NavigationListItem");
        const run = () => {
          setActive(i);
          if (item.action !== undefined) resolver.execute({ action: item.action, widget: u.widget, scope: u.scope, property: `items/${i}/action` });
        };
        return (
          <li
            key={i}
            className={joinClasses(item.class, design.classes, "mx-navigationlist-item", active === i && "active")}
            style={design.style}
            role={item.action !== undefined ? "button" : undefined}
            data-roving-tabindex=""
            tabIndex={i === 0 ? 0 : -1}
            onClick={(e) => {
              e.preventDefault();
              run();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") run();
            }}
          >
            {item.children}
          </li>
        );
      })}
    </ul>
  );
}
