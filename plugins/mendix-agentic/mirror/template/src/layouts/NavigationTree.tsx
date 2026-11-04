/**
 * NavigationTree — Atlas Core's *Navigation tree* widget (the sidebar menu), reproduced from the
 * client's `NavigationTree` (deployment/web/dist/chunks/Atlas_Core.OCH_UpdateUserLanguage-*.js,
 * measured on 11.12.0):
 *
 *   <div class="mx-navigationtree mx-name-X {class}" tabindex="-1">
 *     <div class="navbar-inner">
 *       <ul role="menu">
 *         <li class="[mx-navigationtree-has-items mx-navigationtree-collapsed]" role="none">
 *           <a class="mx-name-X-{i}[ active][ dropbox]" href="#" role="menuitem" title="{caption}"
 *              [aria-haspopup aria-expanded]><span class="{icon}" aria-hidden="true"></span> {caption}[<span class="caret">]</a>
 *           [<ul role="menu">…</ul>]
 *
 * Items are numbered first (`stableId`, "i" or "i-j"), then the unauthorized ones are dropped (same
 * rule as ./MenuBar.tsx). A leaf click runs its action, marks it active and closes a Slide / Push
 * sidebar (`resetSidebar`); a parent click expands / collapses it. Not reproduced: the active item
 * and expanded items surviving a reload (the client persists them in session storage).
 */
import { useContext, useState, type MouseEvent, type ReactNode } from "react";
import { useDataResolver, useSession, type ModelJson, type UserRole } from "../context.ts";
import { Icon } from "../components/Icon.tsx";
import { joinClasses, useUniversal, type UniversalProps } from "../components/universal.ts";
import type { MenuItem } from "./MenuBar.tsx";
import { roleAllowed } from "./roles.ts";
import { SidebarToggleContext } from "./ScrollContainer.tsx";

export interface NavigationTreeProps extends UniversalProps {
  menu: readonly MenuItem[];
}

interface Identified {
  stableId: string;
  item: MenuItem;
  items?: Identified[];
}

function identify(items: readonly MenuItem[], prefix: string): Identified[] {
  return items.map((item, i) => {
    const stableId = `${prefix}${i}`;
    return { stableId, item, items: item.items ? identify(item.items, `${stableId}-`) : undefined };
  });
}

function filter(menu: Identified, role: UserRole | undefined): Identified[] {
  if (menu.item.action?.allowedRoles && !roleAllowed(role, menu.item.action.allowedRoles)) return [];
  if (menu.items) {
    const kept = menu.items.flatMap((m) => filter(m, role));
    return kept.length ? [{ ...menu, items: kept }] : [];
  }
  return [menu];
}

export function NavigationTree(props: NavigationTreeProps): ReactNode {
  const u = useUniversal(props);
  const session = useSession();
  const resolver = useDataResolver();
  const { resetSidebar } = useContext(SidebarToggleContext);
  const [active, setActive] = useState<string | undefined>(undefined);
  const [expanded, setExpanded] = useState<readonly string[]>([]);
  if (!u.visible) return null;

  const run = (menu: Identified) => {
    const model: ModelJson | undefined = menu.item.action?.model;
    if (model !== undefined) resolver.execute({ action: model, widget: u.widget, scope: u.scope, property: "action" });
    setActive(menu.stableId);
    resetSidebar();
  };
  const onClick = (menu: Identified) => {
    if (menu.items?.length) setExpanded((e) => (e.includes(menu.stableId) ? e.filter((id) => id !== menu.stableId) : [...e, menu.stableId]));
    else run(menu);
  };
  const renderTree = (menus: Identified[]): ReactNode => (
    <ul role="menu">
      {menus.map((menu, index) => {
        const hasChildren = Boolean(menu.items?.length);
        const isExpanded = expanded.includes(menu.stableId);
        const caption = menu.item.caption;
        return (
          <li
            key={index}
            className={joinClasses(hasChildren && "mx-navigationtree-has-items", hasChildren && !isExpanded && "mx-navigationtree-collapsed")}
            role="none"
          >
            <a
              className={joinClasses(`mx-name-${props.name}-${menu.stableId}`, active === menu.stableId && "active", hasChildren && "dropbox")}
              href="#"
              role="menuitem"
              title={caption}
              aria-haspopup={hasChildren || undefined}
              aria-expanded={hasChildren ? isExpanded : undefined}
              onClick={(e: MouseEvent) => {
                e.preventDefault();
                e.stopPropagation();
                onClick(menu);
              }}
            >
              {menu.item.icon !== undefined ? <Icon icon={menu.item.icon} /> : null}
              {` ${caption}`}
              {hasChildren ? <span className="caret" /> : null}
            </a>
            {hasChildren ? renderTree(menu.items!) : null}
          </li>
        );
      })}
    </ul>
  );
  const menus = identify(props.menu, "").flatMap((m) => filter(m, session.role));
  return (
    <div className={joinClasses("mx-navigationtree", u.className)} style={u.style} tabIndex={-1}>
      <div className="navbar-inner">{renderTree(menus)}</div>
    </div>
  );
}
