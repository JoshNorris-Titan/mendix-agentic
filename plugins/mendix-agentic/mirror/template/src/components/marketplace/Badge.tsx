/**
 * Badge — the *Badge* pluggable widget (com.mendix.widget.custom.badge.Badge). Contract §3 "Small
 * marketplace widgets"; golden: deployment/web/widgets/com/mendix/widget/custom/badge/Badge.mjs.
 *
 *   <span class="widget-badge {badge|label} mx-name-X {class} {dynamic} [widget-badge-clickable]"
 *         [role="button" tabindex="{tabIndex|0}"] [style]>{value}</span>
 *
 * Props are the widget's properties (the compiled pages pass exactly `type`, `value`, `class` —
 * static or with dynamic classes — and, where set, `onClick`; 12 Badges across the app):
 * - `type`: "badge" | "label" (every Badge in the app is "badge").
 * - `value`: the *Value* caption (model `ct:value`, a Pages$ClientTemplate) — plain text, or a
 *   template with parameters, through the same machinery as every other caption (../caption.ts).
 *   In this app every Badge's template is `{1}` with one parameter, an expression on 6 of the 12
 *   and an ATTRIBUTE on the rest (M5 §3i's "Badge whose value is not an expression"); an attribute
 *   parameter is formatted by the resolver, as the compiled page does. An absent value renders ""
 *   (the widget's `value?.value ?? ""`) — so, unlike a Text, an empty Badge IS `:empty`.
 * - `onClick`: the model's action JSON. Clickable (role, tabindex, `widget-badge-clickable`) only
 *   when the action can execute (DataResolver.canExecute), as the widget checks `canExecute`.
 * - `tabIndex`: rendered only when clickable (default 0).
 */
import type { ReactNode } from "react";
import { useDataResolver, type ModelJson } from "../../context.ts";
import { useCaptionResolver, type Caption } from "../caption.ts";
import { joinClasses, useUniversal, type UniversalProps } from "../universal.ts";

export type BadgeType = "badge" | "label";

export interface BadgeProps extends UniversalProps {
  /** *Type*. Default "badge". */
  type?: BadgeType;
  /** *Value*: the caption (model `ct:value`) — plain text, or a template with parameters. */
  value?: Caption;
  /** *On click* action — the model's action JSON (`true` when only its presence matters). */
  onClick?: ModelJson | true;
  /** *Tab index*: rendered only when clickable; default 0. */
  tabIndex?: number;
}

export function Badge(props: BadgeProps): ReactNode {
  const u = useUniversal(props, "com.mendix.widget.custom.badge.Badge");
  const caption = useCaptionResolver();
  const resolver = useDataResolver();
  if (!u.visible) return null;
  const value = caption(props.value, u.widget, u.scope) ?? "";
  const clickable = props.onClick !== undefined && resolver.canExecute({ action: props.onClick, widget: u.widget, scope: u.scope, property: "onClick" });
  return (
    <span
      role={clickable ? "button" : undefined}
      className={joinClasses("widget-badge", props.type ?? "badge", u.className, clickable && "widget-badge-clickable")}
      style={u.style}
      tabIndex={clickable ? (props.tabIndex ?? 0) : undefined}
      onClick={clickable && props.onClick !== undefined ? () => resolver.execute({ action: props.onClick!, widget: u.widget, scope: u.scope, property: "onClick" }) : undefined}
    >
      {value}
    </span>
  );
}
