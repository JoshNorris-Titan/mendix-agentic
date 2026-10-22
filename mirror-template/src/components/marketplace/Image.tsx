/**
 * Image — the *Image* pluggable widget (com.mendix.widget.web.image.Image). Contract §3 "Small
 * marketplace widgets"; golden: deployment/web/widgets/com/mendix/widget/web/image/Image.mjs.
 *
 *   <div class="mx-image-viewer [mx-image-viewer-responsive] [mx-image-viewer-icon] mx-name-X {class} [hidden]">
 *     <img class="[img-thumbnail]" src="{uri}" style="{style}{size}" alt="{alternative text}" role="img|button" [tabindex]>
 *     — or, for an icon —
 *     <span class="{icon class} [glyphicon]" style="{style} font-size: {iconSize}px;" role="img|button" [aria-label] [tabindex]></span>
 *   </div>
 * With *Background image* (not an icon):
 *   <div class="mx-image-viewer mx-image-background mx-name-X {class}" style="{style}{size} background-image: url('{uri}')">{children}</div>
 *
 * - *Class* goes on the wrapper; *Style* goes on the IMAGE / ICON, not on the wrapper.
 * - `hidden` is added when there is no image (no URI / URL / icon).
 * - Clickable (role="button", tabindex) whenever an *On click* action is set with type "action",
 *   or the type is "enlarge" — the widget does not check whether the action can execute.
 * - The image's inline size follows the widget's own arithmetic, including its quirks (e.g. width
 *   unit "auto" leaves no width; height unit "auto" leaves no height on the `<img>`).
 *
 * Props are the widget's properties, as the model stores them
 * (fixtures/expr/Main.ConsultantDashboard.json → image1, imgHistoryDelete) and the pages compile them:
 * - `imageObject` (datasource "image"): a static image — the model's reference AND the URI the
 *   compiler emits (like Icon's ImageIcon: the file name is not in the model), e.g.
 *   `{ image: "Titan_Theme.Image_collection.Titan_horizontal__tc_and_globe__white_words",
 *      uri: "img/Titan_Theme$Image_collection$Titan_horizontal__tc_and_globe__white_words.svg" }`.
 *   The URI is relative to the app root (the client sets `<base href>`); the page serving it must
 *   resolve `img/…` against the checkout's deployment/web.
 * - `imageIcon` (datasource "icon"): an IconValue (./Icon.tsx), e.g. "Atlas_Core.Atlas.trash-can".
 * - `imageUrl` (datasource "imageUrl") and `alternativeText`: client templates (Caption).
 * - `onClick`: the model's action JSON. Dynamic images (an image attribute) are not supported.
 */
import type { CSSProperties, ReactNode } from "react";
import type { ModelJson } from "../../context.ts";
import { staticImageUri } from "../../data/images.ts";
import { useCaptionResolver, type Caption } from "../caption.ts";
import { iconCollectionClass, type IconValue } from "../Icon.tsx";
import { joinClasses, useUniversal, type UniversalProps } from "../universal.ts";

export type ImageDatasource = "image" | "imageUrl" | "icon";
export type ImageWidthUnit = "auto" | "pixels" | "percentage";
export type ImageHeightUnit = "auto" | "pixels" | "percentage" | "viewport";
export type ImageBoundUnit = "none" | "pixels" | "percentage" | "viewport";

/** A static image: the model's reference and the compiled URI. */
export interface StaticImage {
  image: string;
  uri: string;
}

export interface ImageProps extends UniversalProps {
  /** *Image type*. */
  datasource: ImageDatasource;
  /**
   * Static image (datasource "image"): the model's reference alone
   * (`"Main.Images.Titan_Consulting_logo"`, whose URI is looked up in the build's image table —
   * the model carries no file extension), or the reference and URI together.
   */
  imageObject?: StaticImage | string;
  /** *Image URL* (datasource "imageUrl"). */
  imageUrl?: Caption;
  /** *Icon* (datasource "icon"). */
  imageIcon?: IconValue;
  /** *Background image*. Ignored for icons. */
  isBackgroundImage?: boolean;
  /** Content of a background image (model `children`). */
  children?: ReactNode;
  /** *On click type*. Default "action". */
  onClickType?: "action" | "enlarge";
  /** *On click* action (model `onClick`). */
  onClick?: ModelJson | true;
  /** *Alternative text*. */
  alternativeText?: Caption;
  widthUnit?: ImageWidthUnit;
  width?: number;
  heightUnit?: ImageHeightUnit;
  height?: number;
  minHeightUnit?: ImageBoundUnit;
  minHeight?: number;
  maxHeightUnit?: ImageBoundUnit;
  maxHeight?: number;
  /** *Icon size* in px. */
  iconSize?: number;
  /** *Show*: full image or thumbnail. */
  displayAs?: "fullImage" | "thumbnail";
  /** *Responsive*. */
  responsive?: boolean;
  /** *Tab index* (clickable images). */
  tabIndex?: number;
}

type WebIconLike = { type: "icon" | "glyph"; iconClass: string } | { type: "image"; iconUrl: string };

function webIcon(icon: IconValue): WebIconLike {
  if (typeof icon === "string") return { type: "icon", iconClass: iconCollectionClass(icon) };
  if ("glyph" in icon) return { type: "glyph", iconClass: icon.iconClass };
  return { type: "image", iconUrl: icon.iconUrl };
}

/** The widget's `v(value, unit)`: px number / "N%" / "" (unset). */
function imgDimension(value: number | undefined, unit: string | undefined): number | string {
  return unit === "pixels" ? (value as number) : unit === "percentage" ? `${value}%` : "";
}

/** The widget's `ge(value, unit)`. */
function cssLength(value: number, unit: string): string {
  return `${value}${unit === "pixels" ? "px" : unit === "viewport" ? "vh" : "%"}`;
}

/** The widget's thumbnail URL (`?thumb=true`; throws on a relative URI, as the widget does). */
function thumbnailUri(uri: string | undefined, displayAs: string): string | undefined {
  if (!uri || displayAs === "fullImage") return uri;
  const url = new URL(uri);
  url.searchParams.append("thumb", "true");
  return url.href;
}

/**
 * The URI of a static image prop. A `{ image, uri }` gives its own URI (the hand-built layouts and
 * the S3 goldens pass one); a bare model reference is looked up in the build's image table
 * (src/data/images.ts), because the model does not carry the file extension.
 */
function staticImageUriOf(value: StaticImage | string | undefined, name: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return value.uri;
  const uri = staticImageUri(value);
  if (uri === undefined) throw new Error(`Image "${name ?? "?"}": the build has no file for image ${value} (fixtures/data/images.json — rebuild it after an F5)`);
  return uri;
}

export function Image(props: ImageProps): ReactNode {
  const u = useUniversal(props, "com.mendix.widget.web.image.Image");
  const caption = useCaptionResolver();
  if (!u.visible) return null;

  let type: "image" | "icon" | "glyph" = "image";
  let image: string | undefined;
  if (props.datasource === "image") image = staticImageUriOf(props.imageObject, props.name);
  else if (props.datasource === "imageUrl") image = caption(props.imageUrl ?? "", u.widget, u.scope);
  else if (props.imageIcon !== undefined) {
    const icon = webIcon(props.imageIcon);
    type = icon.type;
    image = icon.type === "image" ? icon.iconUrl : icon.iconClass;
  }
  const altText = caption(props.alternativeText ?? "", u.widget, u.scope);
  const widthUnit = props.widthUnit ?? "auto";
  const width = props.width ?? 100;
  const heightUnit = props.heightUnit ?? "auto";
  const height = props.height ?? 100;
  const displayAs = props.displayAs ?? "fullImage";

  // The widget's size style (images only), merged after Style.
  let size: CSSProperties | false = false;
  if (type === "image") {
    const s: CSSProperties = {};
    s.width = `${width}${widthUnit === "pixels" ? "px" : "%"}`;
    if (heightUnit === "auto") {
      s.height = "auto";
      if ((props.minHeightUnit ?? "none") !== "none" && (props.minHeight ?? 0) > 0) s.minHeight = cssLength(props.minHeight!, props.minHeightUnit!);
      if ((props.maxHeightUnit ?? "none") !== "none" && (props.maxHeight ?? 0) > 0) s.maxHeight = cssLength(props.maxHeight!, props.maxHeightUnit!);
    } else s.height = cssLength(height, heightUnit);
    size = s;
  }
  const style: CSSProperties = { ...u.style, ...(size || {}) };

  const onClickType = props.onClickType ?? "action";
  const clickable = (onClickType === "action" && props.onClick !== undefined) || onClickType === "enlarge";
  const tabIndex = props.tabIndex ?? 0;
  const interaction = clickable ? { role: "button", tabIndex } : { role: "img" };

  if (props.datasource !== "icon" && props.isBackgroundImage) {
    return (
      <div
        className={joinClasses("mx-image-viewer", "mx-image-background", u.className)}
        style={{ ...style, height: imgDimension(height, heightUnit), width: imgDimension(width, widthUnit), backgroundImage: `url('${image}')` }}
      >
        {props.children}
      </div>
    );
  }

  const content =
    type === "image" ? (
      <img
        className={displayAs === "thumbnail" ? "img-thumbnail" : ""}
        src={thumbnailUri(image, displayAs)}
        style={{ ...style, height: imgDimension(height, heightUnit), width: imgDimension(width, widthUnit) }}
        alt={altText}
        {...interaction}
      />
    ) : (
      <span
        className={joinClasses(image, type === "glyph" && "glyphicon")}
        style={{ ...style, fontSize: `${props.iconSize ?? 14}px` }}
        {...(altText ? { "aria-label": altText, role: "img" } : { role: "img" })}
        {...interaction}
      />
    );
  const hasImage = image !== undefined && image.length > 0;
  return (
    <div
      className={joinClasses(
        "mx-image-viewer",
        props.responsive && "mx-image-viewer-responsive",
        (type === "glyph" || type === "icon") && "mx-image-viewer-icon",
        u.className,
        !hasImage && "hidden",
      )}
    >
      {content}
    </div>
  );
}
