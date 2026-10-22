/**
 * The real pluggable widgets the composites render, from the checkout's build output
 * (`deployment/web/widgets/…`, Vite alias `@checkout`). Declared by exact name — an exact module
 * name wins over test/golden/mendix-runtime.d.ts's `@checkout/*` pattern — with the export each
 * module really has (Gallery exports `Gallery`; the others a default). Props are untyped on
 * purpose: ./adapter.ts builds them as the Mendix client's runtime values, not the widget typings.
 */
declare module "@checkout/deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs" {
  import type { ComponentType } from "react";
  const Datagrid: ComponentType<any>;
  export default Datagrid;
}
declare module "@checkout/deployment/web/widgets/com/mendix/widget/web/datagridtextfilter/DatagridTextFilter.mjs" {
  import type { ComponentType } from "react";
  const DatagridTextFilter: ComponentType<any>;
  export default DatagridTextFilter;
}
declare module "@checkout/deployment/web/widgets/com/mendix/widget/web/datagridnumberfilter/DatagridNumberFilter.mjs" {
  import type { ComponentType } from "react";
  const DatagridNumberFilter: ComponentType<any>;
  export default DatagridNumberFilter;
}
declare module "@checkout/deployment/web/widgets/com/mendix/widget/web/datagriddatefilter/DatagridDateFilter.mjs" {
  import type { ComponentType } from "react";
  const DatagridDateFilter: ComponentType<any>;
  export default DatagridDateFilter;
}
declare module "@checkout/deployment/web/widgets/com/mendix/widget/web/datagriddropdownfilter/DatagridDropdownFilter.mjs" {
  import type { ComponentType } from "react";
  const DatagridDropdownFilter: ComponentType<any>;
  export default DatagridDropdownFilter;
}
declare module "@checkout/deployment/web/widgets/com/mendix/widget/web/gallery/Gallery.mjs" {
  import type { ComponentType } from "react";
  export const Gallery: ComponentType<any>;
}
declare module "@checkout/deployment/web/widgets/com/mendix/widget/web/combobox/Combobox.mjs" {
  import type { ComponentType } from "react";
  const Combobox: ComponentType<any>;
  export default Combobox;
}

/**
 * Two chunks of the Mendix 11.12.2 client (Vite alias `mendix` → the install's client package):
 * the registry of attribute ids the filter API validates against. A pluggable widget builds filter
 * conditions with `mendix/filters/builders`, whose `attribute(id)` accepts only an id the client's
 * property wrappers registered (AttributeMetaDataProperty.js does exactly these calls). Chunk names
 * are pinned to the install; a Mendix upgrade renames them and the import fails loudly.
 * - BwrSXnTK.js: `s` ensureAttributeId, `t` registerAttributeType, `o` registerFilterAttribute.
 * - BF3BoJAt.js: `r` registerSortingAttribute.
 */
declare module "mendix/BwrSXnTK" {
  export const s: (attributePath: string, dataSourceId: string) => string;
  export const t: (id: string, attributeType: string, isUnlocalizedDate?: boolean, enumUniverse?: readonly unknown[]) => void;
  export const o: (id: string, filterable: boolean) => void;
}
declare module "mendix/BF3BoJAt" {
  export const r: (id: string, sortable: boolean) => void;
}
