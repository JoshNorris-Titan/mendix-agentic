/**
 * Attribute ids a pluggable widget holds → the qualified attribute name. The mirror registers each
 * attribute it hands a widget in the CLIENT's attribute registry, as the client's property wrappers
 * do (src/components/composites/values.ts), under an id `attr_…`; a list's sort order and a filter's
 * condition (src/data/filter.ts) name attributes by that id. Kept here, apart from the widget code,
 * so the runtime can read it without loading the client's modules.
 */
const NAMES = new Map<string, string>();

/** Remembers that `id` stands for `qualifiedName`. */
export function rememberAttributeId(id: string, qualifiedName: string): void {
  NAMES.set(id, qualifiedName);
}

/** True when the mirror registered `id`. */
export function knowsAttributeId(id: string): boolean {
  return NAMES.has(id);
}

/** The qualified attribute name behind a registered attribute id. */
export function attributeNameOf(id: string): string {
  const name = NAMES.get(id);
  if (name === undefined) throw new Error(`attribute id ${id} was not registered by the mirror`);
  return name;
}
