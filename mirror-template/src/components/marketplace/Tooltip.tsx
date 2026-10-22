/**
 * Tooltip — the *Tooltip* pluggable widget (com.mendix.widget.web.tooltip.Tooltip). Contract §4
 * (tier 2, root only); golden: deployment/web/widgets/com/mendix/widget/web/tooltip/Tooltip.mjs.
 *
 * CLOSED STATE — what the page shows until the trigger is hovered, focused or clicked:
 *
 *   <div class="mx-name-X {class} {dynamic} widget-tooltip widget-tooltip-{tooltipPosition}[-{arrowPosition}]">
 *     <div class="widget-tooltip-trigger">{trigger}</div>
 *   </div>
 *
 * The open bubble (`div.widget-tooltip-content` + `div.widget-tooltip-arrow-{side}`, placed by
 * floating-ui) is not reproduced — see src/layouts/DIVERGENCES.md. The trigger gets no attributes
 * while closed (the widget's `aria-describedby` is set only when open), for every *Open on*.
 *
 * Props are the model's (fixtures/expr/Main.ConsultantDashboard.json → tipHistoryStatus: `object`
 * keys `trigger`, `renderMethod`, `htmlMessage`, `ct:textMessage`, `tooltipPosition`,
 * `arrowPosition`, `openOn`). The widget never renders *Style* (it passes it nowhere), nor
 * *Tab index*; the messages are carried, not rendered.
 */
import type { ReactNode } from "react";
import type { Caption } from "../caption.ts";
import { joinClasses, useUniversal, type UniversalProps } from "../universal.ts";

export interface TooltipProps extends UniversalProps {
  /** *Trigger* — the widgets the tooltip is attached to (model `trigger`). */
  trigger?: ReactNode;
  /** *Render method*: plain text (`textMessage`) or custom widgets (`htmlMessage`). */
  renderMethod?: "text" | "custom";
  /** *Tooltip message* (model `ct:textMessage`). Carried. */
  textMessage?: Caption;
  /** *Custom content* (model `htmlMessage`). Carried. */
  htmlMessage?: ReactNode;
  /** *Tooltip position*. */
  tooltipPosition: "top" | "right" | "bottom" | "left";
  /** *Arrow position*: "none" adds nothing to the position class. */
  arrowPosition?: "none" | "start" | "end";
  /** *Open on*. */
  openOn?: "hover" | "click" | "hoverFocus";
  /** *Tab index* (model). Not rendered by the widget. */
  tabIndex?: number;
}

export function Tooltip(props: TooltipProps): ReactNode {
  const u = useUniversal(props, "com.mendix.widget.web.tooltip.Tooltip");
  if (!u.visible) return null;
  const arrow = props.arrowPosition ?? "none";
  const position = `${props.tooltipPosition}${arrow === "none" ? "" : `-${arrow}`}`;
  return (
    <div className={joinClasses(u.className, "widget-tooltip", `widget-tooltip-${position}`)}>
      <div className="widget-tooltip-trigger">{props.trigger}</div>
    </div>
  );
}
