/**
 * Page-level classes of pages that print through Document Generation — MIRROR-ONLY, app content,
 * starts empty.
 *
 * A page's own *Class* is not in `pg_read_page`'s output, so the fixtures never carry it. Where a
 * page's class changes what it IS (a printed document keyed off `document-content`), copy the
 * class from the compiled page's `classes` export (deployment/web/pages/*.js) into this map. The
 * port never reads this file; `blast` and the port treat a page listed here as a frozen document.
 */
export const DOCUMENT_PAGE_CLASSES: Readonly<Record<string, string>> = {};

/** The document classes for a page, by its model name. */
export function documentPageClasses(page: string): string | undefined {
  return DOCUMENT_PAGE_CLASSES[page];
}

/** True for the frozen printed documents. */
export function isFrozenDocument(page: string): boolean {
  return documentPageClasses(page) !== undefined;
}
