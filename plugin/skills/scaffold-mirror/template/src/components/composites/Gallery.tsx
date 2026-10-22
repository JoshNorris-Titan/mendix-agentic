/**
 * Gallery — the *Gallery* pluggable widget (com.mendix.widget.web.gallery.Gallery 3.9.0).
 * Contract §4 (tier 2): `.widget-gallery` › `-top-bar`, `-header`, `-items`, `-item`, `-footer`,
 * `-{sm|md|lg}-N` column classes — all the widget's own, so the mirror RENDERS THE REAL WIDGET
 * (deployment/web/widgets/com/mendix/widget/web/gallery/Gallery.mjs) with the props the compiled page
 * gives it, built by ./adapter.ts from the model props and S4's sample data.
 *
 * Object scopes (S4's finding, which the adapter follows): the item template (`content`) gets each
 * item as its object; the header (`filtersPlaceholder`) and the empty placeholder
 * (`emptyPlaceholder`) see the ENCLOSING object.
 *
 * Props: universal ones, plus one per property of the model's `object` (./model-props.ts):
 * `datasource`, `content`, `filtersPlaceholder`, `emptyPlaceholder`, `desktopItems` /
 * `tabletItems` / `phoneItems` (the column classes), `onClick`, `itemSelection`, `itemClass` (an
 * expression per item), paging, and the caption texts. `tabIndex` is passed when non-zero.
 */
import { Gallery as RealGallery } from "@checkout/deployment/web/widgets/com/mendix/widget/web/gallery/Gallery.mjs";
import type { ReactNode } from "react";
import { useUniversal, type UniversalProps } from "../universal.ts";
import { modelPropNames, usePluggableProps } from "./adapter.ts";
import type { GalleryModelProps } from "./model-props.ts";

export const GALLERY_WIDGET_ID = "com.mendix.widget.web.gallery.Gallery";
const NAMES = modelPropNames(GALLERY_WIDGET_ID);

export interface GalleryProps extends UniversalProps, GalleryModelProps {
  /** *Tab index*. */
  tabIndex?: number;
}

export function Gallery(props: GalleryProps): ReactNode {
  const u = useUniversal(props, GALLERY_WIDGET_ID);
  const real = usePluggableProps(GALLERY_WIDGET_ID, props, u, NAMES);
  return real ? <RealGallery {...real} /> : null;
}
