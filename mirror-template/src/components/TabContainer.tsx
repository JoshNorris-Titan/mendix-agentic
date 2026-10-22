/**
 * TabContainer + TabPage — Studio Pro *Tab container* (Pages$TabContainer) and its *Tab pages*
 * (Pages$TabPage). Contract §3.
 *
 * NO ORACLE: the real TabContainer.js pulls in the Mendix client store (NestedStoreProvider,
 * usePersistentState) and throws outside the client ("Did not expect an argument to be
 * undefined"). Its golden is a HAND FIXTURE written from the contract doc §3 and a reading of
 * TabContainer.js (test/S2/fixtures/TabContainer.*.html).
 *
 *   <div class="mx-tabcontainer mx-name-X {class}">
 *     <ul class="nav nav-tabs mx-tabcontainer-tabs" role="tablist">
 *       <li class="[active]" role="presentation">                 ← `class=""` when not active
 *         <a href="#" class="mx-name-{tab}" id="{id}-t{i}" aria-controls="{id}-p{i}" role="tab"
 *            aria-selected="true|false" data-roving-tabindex="" tabindex="0|-1">
 *           {caption}<span class="mx-tabcontainer-badge" style="display: inline-block|none">{badge}</span>
 *         </a>
 *       </li>                                                      ← omitted for a hidden tab
 *     </ul>
 *     <div class="tab-content mx-tabcontainer-content" data-focusindex="0">
 *       <div class="tab-pane mx-tabcontainer-pane [active]" id="{id}-p{i}" role="tabpanel"
 *            aria-labelledby="{id}-t{i}" [style="display: none"]>{content}</div>     ← every tab
 *     </div>
 *   </div>
 *
 * - A hidden tab: `<li>` omitted, pane kept with `display: none` and no content.
 * - Inactive visible tabs render their content too (the CSS hides inactive panes).
 * - The active tab: *Default page*, or the next visible tab after it (wrapping) when it is hidden.
 * - The caption renders as given (no InlineText): an empty caption is empty.
 * - `data-roving-tabindex` / `tabindex` on the tab links are written by the client's roving tab
 *   index after mount: every visible tab link is managed, the first one gets 0, the rest -1.
 * - Ids: the real ones are `id_{random}_{n}-t{i}`; the mirror uses its deterministic element id.
 * - Clicking a tab switches to it (2026-09-28, CC contacts — before that the mirror's tabs were
 *   static and a second tab could not be reached). The first render is unchanged: the choice is
 *   state, starting from nothing, so the default page decides until a tab is clicked.
 * - Not reproduced: the invalid-field indicator (`span.mx-tabcontainer-indicator`, needs the
 *   client's validation store) and `useLegacyResize` inline heights on `.tab-content`.
 */
import { Children, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { evaluateBoolean, useExpressionEvaluator, useSession, usePage, widgetIdFor } from "../context.ts";
import { useCaptionResolver, type Caption } from "./caption.ts";
import { joinClasses, useElementId, useUniversal, type RawProps, type UniversalProps } from "./universal.ts";

export interface TabPageProps {
  /** Tab page name → `mx-name-{name}` on its tab link. */
  name: string;
  /** *Caption* (model `t:caption`): a plain translatable text, never a template — compiled as TextProperty. */
  caption?: string;
  /** *Visibility*: `false` hides; a string is a Mendix expression source. */
  visible?: boolean | string;
  /** *Badge* (model `badge`, a client template): plain text or a template with parameters. */
  badge?: Caption;
  /** Model properties the mirror does not render (refreshOnShow, …). */
  raw?: RawProps;
  /** The tab page's widgets. */
  children?: ReactNode;
}

/** A tab page. Only meaningful as a direct child of <TabContainer>; renders nothing on its own. */
export function TabPage(_props: TabPageProps): ReactNode {
  return null;
}

export interface TabContainerProps extends UniversalProps {
  /** *Default page*: the name of a tab page. Default: the first. */
  defaultPage?: string;
  /** <TabPage> elements. */
  children?: ReactNode;
}

export function TabContainer(props: TabContainerProps): ReactNode {
  const u = useUniversal(props, "TabContainer");
  const id = useElementId(u.widget);
  const evaluator = useExpressionEvaluator();
  const session = useSession();
  const page = usePage();
  const resolveCaption = useCaptionResolver();
  const [chosen, setChosen] = useState<number | undefined>(undefined);
  if (!u.visible) return null;

  const tabs = Children.toArray(props.children).filter(
    (c): c is ReactElement<TabPageProps> => isValidElement(c) && c.type === TabPage,
  );
  const visibleTabs = tabs.map(({ props: tab }) => {
    const widget = { name: tab.name, widgetId: widgetIdFor(page, tab.name) };
    if (tab.visible === false || !session.isAllowed(widget)) return false;
    if (typeof tab.visible === "string") {
      return evaluateBoolean(evaluator, { source: tab.visible, kind: "visible", widget, scope: u.scope });
    }
    return true;
  });

  let defaultIndex = 0;
  if (props.defaultPage !== undefined) {
    defaultIndex = tabs.findIndex((t) => t.props.name === props.defaultPage);
    if (defaultIndex < 0) throw new Error(`TabContainer "${props.name}": defaultPage "${props.defaultPage}" is not one of its tab pages`);
  }
  // computeVisibleIndex: from the default, the first visible tab (wrapping); none visible → the default.
  let active = -1;
  if (tabs.length > 0) {
    active = defaultIndex;
    for (let i = 0; i < tabs.length; i++) {
      const at = (defaultIndex + i) % tabs.length;
      if (visibleTabs[at]) {
        active = at;
        break;
      }
    }
  }
  if (chosen !== undefined && visibleTabs[chosen]) active = chosen;
  const firstVisible = visibleTabs.indexOf(true);

  return (
    <div className={joinClasses("mx-tabcontainer", u.className)} style={u.style}>
      <ul className="nav nav-tabs mx-tabcontainer-tabs" role="tablist">
        {tabs.map(({ props: tab }, i) =>
          visibleTabs[i] ? (
            <li key={i} className={active === i ? "active" : ""} role="presentation">
              <a
                href="#"
                className={`mx-name-${tab.name}`}
                id={`${id}-t${i}`}
                aria-controls={`${id}-p${i}`}
                role="tab"
                aria-selected={active === i}
                data-roving-tabindex=""
                tabIndex={i === firstVisible ? 0 : -1}
                onClick={(e) => {
                  e.preventDefault();
                  setChosen(i);
                }}
              >
                {tab.caption ?? ""}
                {tab.badge !== undefined
                  ? (() => {
                      const badge = resolveCaption(tab.badge, { name: tab.name, widgetId: widgetIdFor(page, tab.name) }, u.scope);
                      return (
                        <span className="mx-tabcontainer-badge" style={{ display: badge ? "inline-block" : "none" }}>
                          {badge}
                        </span>
                      );
                    })()
                  : null}
              </a>
            </li>
          ) : null,
        )}
      </ul>
      <div className="tab-content mx-tabcontainer-content" data-focusindex="0">
        {tabs.map(({ props: tab }, i) => (
          <div
            key={i}
            className={joinClasses("tab-pane", "mx-tabcontainer-pane", active === i && "active")}
            style={visibleTabs[i] ? undefined : { display: "none" }}
            id={`${id}-p${i}`}
            role="tabpanel"
            aria-labelledby={`${id}-t${i}`}
          >
            {visibleTabs[i] ? tab.children : null}
          </div>
        ))}
      </div>
    </div>
  );
}
