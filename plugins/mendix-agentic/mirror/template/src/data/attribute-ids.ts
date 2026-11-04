/**
 * Attribute ids a pluggable widget holds → the qualified attribute name. The mirror registers each
 * attribute it hands a widget in the CLIENT's attribute registry, as the client's property wrappers
 * do (src/components/composites/values.ts), under an id `attr_…`; a list's sort order and a filter's
 * condition (src/data/filter.ts) name attributes by that id. Kept here, apart from the widget code,
 * so the runtime can read it without loading the client's modules.
 *
 * A column that shows a LINKED item's value (its `attributeRef.entityRef` association steps, e.g. an
 * order line's column showing its order's number) registers those steps with the id, so a filter on
 * that column reads the value from the item the steps reach, not from the row itself
 * (`attributePathOf`, src/data/runtime.ts → the filter's owner callback).
 */
const NAMES = new Map<string, string>();

/** Attribute id → the `attributeRef.entityRef` association steps it is read over (none: on the object itself). */
const PATHS = new Map<string, unknown>();

/** Remembers that `id` stands for `qualifiedName`, read over `entityRef`'s association steps when given. */
export function rememberAttributeId(id: string, qualifiedName: string, entityRef?: unknown): void {
  NAMES.set(id, qualifiedName);
  if (entityRef !== undefined && entityRef !== null) PATHS.set(id, entityRef);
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

/** The association steps (`entityRef`) a registered attribute id is read over, or undefined when it is read directly. */
export function attributePathOf(id: string): unknown {
  return PATHS.get(id);
}
