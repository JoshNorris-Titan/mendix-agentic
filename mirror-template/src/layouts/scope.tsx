/**
 * Widget-id scopes inside a layout.
 *
 * The compiler names a layout's widgets `l.{Module.Layout}.{name}` and the widgets of a snippet
 * placed in the layout `l.{Module.Snippet}.{name}` (a snippet on a page: `p.{Module.Snippet}.{name}`;
 * a repeated placement adds the build's `.N`). Each scope below gives its widgets exactly those ids
 * through context.ts's PageInfo (layoutScope / snippetScope), so Session.isAllowed, the role-gate
 * table and every other lookup by compiled id find layout and snippet widgets under their real ids
 * — and a page's own `container1` never shares an id with the layout's.
 *
 * `PageContent` restores the page's own context around the content a page puts in a placeholder.
 */
import type { ReactNode } from "react";
import { layoutScope, PageContext, snippetScope, usePage, type PageInfo } from "../context.ts";

/** A layout's own widgets: `l.{layout}.{name}`. */
export function LayoutScope({ layout, children }: { layout: string; children?: ReactNode }): ReactNode {
  return <PageContext.Provider value={layoutScope(layout)}>{children}</PageContext.Provider>;
}

/**
 * A snippet's widgets, in the document it is placed in: the host's prefix (`l.` in a layout, `p.`
 * on a page) and the snippet's qualified name. `instance` is the build's `.N` suffix of a repeated
 * placement (the first placement has none).
 */
export function SnippetScope({ snippet, instance, children }: { snippet: string; instance?: string; children?: ReactNode }): ReactNode {
  const host = usePage();
  return <PageContext.Provider value={snippetScope(host, snippet, instance)}>{children}</PageContext.Provider>;
}

export function PageContent({ page, children }: { page: PageInfo; children?: ReactNode }): ReactNode {
  return <PageContext.Provider value={page}>{children}</PageContext.Provider>;
}
