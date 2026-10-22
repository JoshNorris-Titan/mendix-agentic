/**
 * ListView — Studio Pro *List view* (Pages$ListView). Contract §3; golden:
 * mendix/widgets/web/ListView.js.
 *
 *   <div class="mx-listview mx-name-X {class} [mx-listview-clickable]">
 *     <ul>
 *       <li class="mx-name-index-{i}" tabindex="-1|0" [role="button"]>
 *         <div class="mx-dataview" data-focusindex="0"><div class="mx-dataview-content">…template…</div></div>
 *       </li>
 *       <li class="mx-listview-empty"><label>No items found</label></li>        ← only when empty
 *     </ul>
 *     <button type="button" class="btn mx-button mx-listview-loadMore"><span class="mx-icon-filled mx-icon-repeat"></span> Load more...</button>
 *   </div>                                                                        ↑ only when more items than a page
 *
 * Items: `items` (static objects — S2) or `dataSource` (DataResolver.list — S8). Each item gets
 * its own object scope (so attribute-bound widgets in the template resolve per item) and its own
 * element-id scope. The template (`children`) is the model's `widgets`: the same for every item.
 *
 * Paging: with *Page size* N > 0 the list shows the first N items and the load-more button when
 * there are more — what the real client shows before "Load more" is clicked.
 * With a *click action* every item is `role="button" tabindex="0"`; without, `tabindex="-1"`.
 * Texts are the project's system texts. Not rendered: the search bar (a data-source search,
 * unused in the app) and selection (`selected`).
 */
import { useContext, type ReactNode } from "react";
import { ObjectContext, useDataResolver, type ModelJson, type ObjectScope } from "../context.ts";
import { systemText } from "./systemTexts.ts";
import { IdScopeContext, joinClasses, useUniversal, type UniversalProps } from "./universal.ts";

export interface ListViewProps extends UniversalProps {
  /** Static items (fixture objects). Takes precedence over `dataSource`. */
  items?: readonly unknown[];
  /** The model's `dataSource` JSON; resolved by DataResolver.list. */
  dataSource?: ModelJson;
  /** The item template (model `widgets`). */
  children?: ReactNode;
  /** *On click* action (model `clickAction`). Any value makes items clickable. */
  clickAction?: ModelJson | true;
  /** *Page size*. Default 10; 0 = no paging. */
  pageSize?: number;
}

export function ListView(props: ListViewProps): ReactNode {
  const u = useUniversal(props, "ListView");
  const resolver = useDataResolver();
  const idScope = useContext(IdScopeContext);
  if (!u.visible) return null;

  let scopes: readonly ObjectScope[];
  if (props.items !== undefined) scopes = props.items.map((object) => ({ object, parent: u.scope }));
  else if (props.dataSource !== undefined) scopes = resolver.list({ dataSource: props.dataSource, widget: u.widget, scope: u.scope });
  else scopes = [];

  const pageSize = props.pageSize ?? 10;
  const shown = pageSize > 0 ? scopes.slice(0, pageSize) : scopes;
  const hasMore = shown.length < scopes.length;
  const clickable = props.clickAction !== undefined;

  return (
    <div className={joinClasses("mx-listview", u.className, clickable && "mx-listview-clickable")} style={u.style}>
      <ul>
        {shown.length === 0 ? (
          <li className="mx-listview-empty">
            <label>{systemText("mxui.widget.ListView.no_items")}</label>
          </li>
        ) : null}
        {shown.map((scope, index) => (
          <li key={index} className={`mx-name-index-${index}`} tabIndex={clickable ? 0 : -1} role={clickable ? "button" : undefined}>
            <div className="mx-dataview" data-focusindex="0">
              <div className="mx-dataview-content">
                <IdScopeContext.Provider value={`${idScope}_${index}`}>
                  <ObjectContext.Provider value={scope}>{props.children}</ObjectContext.Provider>
                </IdScopeContext.Provider>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {hasMore ? (
        <button type="button" className="btn mx-button mx-listview-loadMore">
          <span className="mx-icon-filled mx-icon-repeat" /> {systemText("mxui.widget.ListView.load_more")}
        </button>
      ) : null}
    </div>
  );
}
