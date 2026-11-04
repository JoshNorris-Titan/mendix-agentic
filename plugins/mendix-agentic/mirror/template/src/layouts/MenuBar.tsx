/**
 * MenuBar — Studio Pro *Menu bar* (Forms$MenuBar), the top-bar navigation. Golden:
 * mendix/widgets/web/MenuBar.js + its helpers (Dz7a2hOK.js: preProcessMenus, createAnchor).
 *
 *   <div class="navbar navbar-default mx-navbar mx-name-X {class}" tabindex="-1">
 *     <ul class="nav navbar-nav" role="menu">
 *       <li class="mx-navbar-item [dropdown]" role="none">
 *         <a class="mx-name-X-{i}" href="#" role="menuitem" title="{caption}" [aria-haspopup aria-expanded="false"]>
 *           <span class="mx-icon-lined mx-icon-…" aria-hidden="true"></span> {caption}[<b class="caret"></b>]
 *         </a>
 *         [<ul class="dropdown-menu mx-navbar-submenu" role="menu"><li class="mx-navbar-subitem" role="none"><a class="mx-name-X-{i}-{j}" …>]
 *
 * ROLE FILTER (what the client does, reproduced): items are numbered FIRST (`stableId` = the item's
 * position in the model's menu, "i" or "i-j"), THEN every item whose action is not authorized for
 * the user is dropped, and a parent left with no children is dropped too. So the anchors keep
 * their model position: a role that may open only the second item sees only that item, as
 * `mx-name-menuBar2-1`. "Authorized" = the session's role is in the action's compiled
 * `allowedRoles` (./roles.ts). An item without an action, or whose compiled action carries no
 * `allowedRoles` list, is always kept.
 *
 * A CLICK RUNS THE ITEM'S ACTION (mirror navigation) — see `onRun` in MenuBar below.
 *
 * Not reproduced: the active item (`active` — set only after a menu click in the running client;
 * on page load none is active) and an open sub-menu (`open`).
 * `href` is always "#": a menu action's address comes from `config.address` /
 * `pageAddressExpression`, and no menu action in the compiled layouts has either.
 */
import type { MouseEvent, ReactNode } from "react";
import { useDataResolver, useSession, type ModelJson, type UserRole } from "../context.ts";
import { Icon, iconCollectionClass, type IconValue } from "../components/Icon.tsx";
import { joinClasses, useUniversal, type UniversalProps } from "../components/universal.ts";
import { roleAllowed } from "./roles.ts";

export interface MenuItemAction {
  /** The model's action, as the navigation document stores it (opaque), e.g. `{ $Type: "Forms$MicroflowAction", … }`. */
  model?: ModelJson;
  /** COMPILED-ONLY: the action's `allowedRoles` in deployment/web/layouts/*.js (derived from its security);
   *  absent = the compiled action carries none, and every role sees the item. */
  allowedRoles?: readonly UserRole[];
}

/** One menu item (Menus$MenuItem). */
export interface MenuItem {
  /** *Caption*. */
  caption: string;
  /** *Icon*. */
  icon?: IconValue;
  /** *Alternative text* — read only when the caption is empty (then it labels the icon). */
  alternativeText?: string;
  /** *On click*. */
  action?: MenuItemAction;
  /** Sub-items. */
  items?: readonly MenuItem[];
}

export interface MenuBarProps extends UniversalProps {
  /** The menu (the navigation profile's menu, or a menu document). */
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

function MenuIcon({ icon, altText }: { icon: IconValue; altText: string | undefined }): ReactNode {
  if (!altText) return <Icon icon={icon} />;
  // components/web/Icon.js: with an alt text the icon is labelled instead of aria-hidden.
  if (typeof icon === "string") return <span className={iconCollectionClass(icon)} aria-label={altText} />;
  if ("glyph" in icon) return <span className={`glyphicon ${icon.iconClass}`} aria-label={altText} />;
  return <img src={icon.iconUrl} alt={altText} />;
}

function Anchor({ widget, menu, caret, onRun }: { widget: string; menu: Identified; caret?: boolean; onRun: (action: ModelJson) => void }): ReactNode {
  const caption = menu.item.caption;
  const hasChildren = Boolean(menu.items?.length);
  const model = menu.item.action?.model;
  const onClick = (e: MouseEvent) => {
    // `href` is "#", so the default would jump to the top of the page whatever else happens.
    e.preventDefault();
    if (model !== undefined) onRun(model);
  };
  return (
    <a
      className={`mx-name-${widget}-${menu.stableId}`}
      href="#"
      role="menuitem"
      title={caption}
      aria-haspopup={hasChildren || undefined}
      aria-expanded={hasChildren ? false : undefined}
      onClick={onClick}
    >
      {menu.item.icon !== undefined ? <MenuIcon icon={menu.item.icon} altText={caption ? undefined : menu.item.alternativeText} /> : null}
      {` ${caption}`}
      {caret ? <b className="caret" /> : null}
    </a>
  );
}

export function MenuBar(props: MenuBarProps): ReactNode {
  const u = useUniversal(props);
  const session = useSession();
  const resolver = useDataResolver();
  // A click RUNS the item's action through the same resolver a button's does (src/data/runtime.ts):
  // `Forms$FormAction` opens its page, `Forms$MicroflowAction` runs its microflow and the flow's own
  // `Show page` is what lands — so there is no second table of where each item leads. The handler is
  // not in the DOM: the markup is unchanged, and test/S3/navigation.test.ts holds it.
  //
  // The role filter below has already dropped every item this role may not reach, so the gate the
  // resolver looks up (by compiled widget id, which a menu item has none of) is rightly absent.
  const onRun = (action: ModelJson) => resolver.execute({ action, widget: u.widget, scope: u.scope, property: "action" });
  if (!u.visible) return null;
  const menus = identify(props.menu, "").flatMap((m) => filter(m, session.role));
  return (
    <div className={joinClasses("navbar", "navbar-default", "mx-navbar", u.className)} style={u.style} tabIndex={-1}>
      <ul className="nav navbar-nav" role="menu">
        {menus.map((menu, index) => {
          const hasChildren = Boolean(menu.items?.length);
          return (
            <li key={index} className={joinClasses("mx-navbar-item", hasChildren && "dropdown")} role="none">
              <Anchor widget={props.name} menu={menu} caret={hasChildren} onRun={onRun} />
              {hasChildren ? (
                <ul className="dropdown-menu mx-navbar-submenu" role="menu">
                  {menu.items!.map((sub, subIndex) => (
                    <li key={subIndex} className="mx-navbar-subitem" role="none">
                      <Anchor widget={props.name} menu={sub} onRun={onRun} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
