/**
 * Static images: the model's qualified image name → the URI the page compiler emits.
 *
 * The model stores an *Image* widget's static image as a reference only
 * (`Main.Images.Titan_Consulting_logo`); the file name — and so the extension — exists only in the
 * build. `fixtures/data/images.json` carries the mapping, built from the checkout's
 * `deployment/web/img` by src/data/images-build.ts. BUILD-STALE: it is the last F5's images.
 */
import imagesJson from "../../fixtures/data/images.json";

export interface ImageTable {
  $comment: string;
  source: { dir: string; mtime: string };
  /** Qualified image name → URI relative to the app root, e.g. `img/Main$Images$logo.svg`. */
  images: Record<string, string>;
}

export const IMAGE_TABLE: ImageTable = imagesJson as ImageTable;

/** The compiled URI of a static image, or undefined when the build has no file for it. */
export function staticImageUri(image: string): string | undefined {
  return IMAGE_TABLE.images[image];
}
