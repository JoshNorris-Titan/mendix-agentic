/**
 * StaticImageViewer — Studio Pro's core *Static image* (Pages$StaticImageViewer), compiled to the client's
 * own `mendix/widgets/web/Image` (not the Image pluggable widget). Read from the client
 * (mendix/widgets/web/Image.js, compiled as deployment/web/dist/chunks/Image-*.js, the 2 KB one;
 * identical on 11.12.2 and 11.15.0):
 *
 *   <img class="mx-image mx-name-X {class} [img-responsive]" src="{uri}" role="presentation" | alt="{text}"
 *        style="{style} width|height: {size}">           ← max-width / max-height when BOTH are in px
 *   no image: <img style="display: none">
 *
 * Model → compiled (one case, measured on 11.12.2): width 40 / Pixels → `width="40px"`, height Auto → no
 * height. Percentage → "N%" is inferred from the unit name. Not reproduced: *On click* (not seen yet)
 * and the enlarge-on-click zoom.
 */
import type { CSSProperties, ReactNode } from "react";
import { staticImageUri } from "../data/images.ts";
import { useCaptionResolver, type Caption } from "./caption.ts";
import { joinClasses, useUniversal, type UniversalProps } from "./universal.ts";

export type StaticImageViewerUnit = "Auto" | "Pixels" | "Percentage";

export interface StaticImageViewerProps extends UniversalProps {
  /** *Image*: the image document, e.g. "Shop.Images.icon_cart". */
  image: string;
  /** *Alternative text* (model `ct:alternativeText`). */
  alternativeText?: Caption;
  width?: number;
  widthUnit?: StaticImageViewerUnit;
  height?: number;
  heightUnit?: StaticImageViewerUnit;
  /** *Responsive* → `img-responsive`. */
  responsive?: boolean;
  tabIndex?: number;
}

function size(value: number | undefined, unit: StaticImageViewerUnit | undefined): string | undefined {
  if (unit === "Pixels") return `${value ?? 0}px`;
  if (unit === "Percentage") return `${value ?? 0}%`;
  return undefined;
}

export function StaticImageViewer(props: StaticImageViewerProps): ReactNode {
  const u = useUniversal(props, "StaticImageViewer");
  const resolveCaption = useCaptionResolver();
  if (!u.visible) return null;
  const uri = staticImageUri(props.image);
  if (!uri) return <img style={{ display: "none" }} />;
  const width = size(props.width, props.widthUnit);
  const height = size(props.height, props.heightUnit);
  const maxSize = width?.endsWith("px") && height?.endsWith("px");
  const alt = props.alternativeText !== undefined ? resolveCaption(props.alternativeText, u.widget, u.scope) : undefined;
  const style: CSSProperties = {
    ...u.style,
    ...(maxSize ? { maxHeight: height, maxWidth: width } : { height, width }),
  };
  return (
    <img
      className={joinClasses("mx-image", u.className, props.responsive && "img-responsive")}
      src={uri}
      {...(alt ? { alt } : { role: "presentation" })}
      style={style}
    />
  );
}
