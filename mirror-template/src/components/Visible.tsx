/**
 * Visible — a visibility condition on its own (the compiler's ConditionalVisibilityWrapper,
 * contract §2): `visible ? children : null`, with no element of its own. Every component already
 * takes `visible` as a universal prop; use this only to gate content that is not one widget
 * (e.g. an inlined snippet's widgets).
 *
 * It renders no element, so it takes only the universal props that do not need one: `name` (the
 * widget whose visibility this is — used for the role gate and error messages), `visible` and
 * `raw`. `class`, `style` and `dynamicClass` are rejected by the type.
 * Golden: ConditionalVisibilityWrapper.js.
 */
import type { ReactNode } from "react";
import { useUniversal, type UniversalProps } from "./universal.ts";

export interface VisibleProps extends Pick<UniversalProps, "name" | "raw"> {
  /** `false` hides; a string is a Mendix expression source. */
  visible: boolean | string;
  class?: never;
  style?: never;
  dynamicClass?: never;
  children?: ReactNode;
}

export function Visible(props: VisibleProps): ReactNode {
  const u = useUniversal({ name: props.name, visible: props.visible });
  return u.visible ? props.children : null;
}
