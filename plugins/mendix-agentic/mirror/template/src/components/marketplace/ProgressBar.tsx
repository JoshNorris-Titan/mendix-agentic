/**
 * ProgressBar — the *Progress bar* pluggable widget (com.mendix.widget.custom.progressbar.ProgressBar).
 * Contract §3 "Small marketplace widgets"; golden:
 * deployment/web/widgets/com/mendix/widget/custom/progressbar/ProgressBar.mjs.
 *
 *   <div class="widget-progress-bar progress-bar-medium progress-bar-primary {class}" style={style}>
 *     <div class="progress [widget-progress-bar-alert] [widget-progress-bar-clickable]">
 *       <div class="progress-bar" [title]="{label}" style="width: {percentage}%">{label}</div>
 *     </div>
 *     [<div class="alert alert-danger widget-progress-bar" role>{error}</div>]   (only when there is one)
 *   </div>
 *
 * Straight from the widget's own code:
 * - the percentage is `round((value − min) / (max − min) × 100)`, absolute, clamped to 0 below the
 *   minimum and 100 above the maximum;
 * - `widget-progress-bar-alert` is added when **maxValue < 1** (not when the value is out of range);
 * - the error Alert renders only for max < min, value < min or value > max, and `Alert` renders
 *   nothing when it has no children — so a valid bar has no alert element at all;
 * - `title` is set only when the label is a string; a null label leaves the inner div empty.
 *
 * Props are the model's `object` keys. *Progress value type* (`type`) picks which trio is read:
 *   static      staticCurrentValue / staticMinValue / staticMaxValue      (numbers)
 *   expression  expressionCurrentValue / expressionMinValue / expressionMaxValue (expression sources)
 *   dynamic     dynamicCurrentValue / …                                    (attributes)
 * The app uses `static` (Project_Details_TitanManager) and `expression` (ConsultantDetailsPopup);
 * `dynamic` is not reproduced — it needs an attribute per bound value, which no page uses.
 *
 * NOTE (M5 §3j W3): `type` is a pluggable-widget property keyed `type`, which `pg_patch_page`
 * silently resets to its default. P2 refuses every MCP write to a page holding a non-default one —
 * today `Main.ConsultantDetailsPopup`. Nothing here changes that; the mirror only renders it.
 */
import type { ReactNode } from "react";
import { evaluateString, useExpressionEvaluator, useDataResolver, type ModelJson } from "../../context.ts";
import { useCaptionResolver, type Caption } from "../caption.ts";
import { joinClasses, useUniversal, type UniversalProps } from "../universal.ts";

export type ProgressBarType = "static" | "expression" | "dynamic";
export type ProgressBarLabelType = "text" | "percentage" | "custom";

export interface ProgressBarProps extends UniversalProps {
  /** *Progress value type*. Default "static" (the widget XML's default). */
  type?: ProgressBarType;
  staticCurrentValue?: number;
  staticMinValue?: number;
  staticMaxValue?: number;
  /** Mendix expression sources, read when `type` is "expression". */
  expressionCurrentValue?: string;
  expressionMinValue?: string;
  expressionMaxValue?: string;
  /** *Show label*. */
  showLabel?: boolean;
  /** *Label type*. */
  labelType?: ProgressBarLabelType;
  /** *Label text* (model `ct:labelText`), shown when `labelType` is "text". */
  labelText?: Caption;
  /** *Custom label* widgets, shown when `labelType` is "custom". */
  customLabel?: ReactNode;
  /** *On click* action — the model's action JSON. */
  onClick?: ModelJson | true;
  tabIndex?: number;
  /** *Editability* (model). The widget renders nothing from it; carried for round-trip. */
  editable?: string;
  /** *Editable condition* (model `conditionalEditabilitySettings.expression`). Carried. */
  editabilityCondition?: string;
}

/** The widget's own arithmetic (ProgressBar.mjs): clamped, rounded, absolute. */
export function progressPercentage(value: number, min: number, max: number): number {
  if (value < min) return 0;
  if (value > max) return 100;
  return Math.abs(Math.round(((value - min) / (max - min)) * 100));
}

/** The widget's own validation messages, in its own order. */
function errorFor(value: number, min: number, max: number): string | null {
  if (max < min) return "Error in progress bar values: The maximum value is lower than the minimum value.";
  if (value < min) return "Error in progress bar values: The progress value is lower than the minimum value.";
  if (value > max) return "Error in progress bar values: The progress value is higher than the maximum value.";
  return null;
}

export function ProgressBar(props: ProgressBarProps): ReactNode {
  const u = useUniversal(props, "com.mendix.widget.custom.progressbar.ProgressBar");
  const evaluator = useExpressionEvaluator();
  const caption = useCaptionResolver();
  const resolver = useDataResolver();
  if (!u.visible) return null;

  const type = props.type ?? "static";
  if (type === "dynamic") throw new Error(`ProgressBar "${props.name}": *Progress value type* "dynamic" is not reproduced (no page in the app uses it)`);
  const expression = (source: string | undefined, fallback: number): number => {
    if (source === undefined) return fallback;
    const text = evaluateString(evaluator, { source, kind: "caption", widget: u.widget, scope: u.scope });
    return Number(text === "" ? fallback : text);
  };
  const value = type === "static" ? (props.staticCurrentValue ?? 0) : expression(props.expressionCurrentValue, 0);
  const min = type === "static" ? (props.staticMinValue ?? 0) : expression(props.expressionMinValue, 0);
  const max = type === "static" ? (props.staticMaxValue ?? 100) : expression(props.expressionMaxValue, 100);

  const percentage = progressPercentage(value, min, max);
  const error = errorFor(value, min, max);
  const clickable = props.onClick !== undefined && resolver.canExecute({ action: props.onClick, widget: u.widget, scope: u.scope, property: "onClick" });
  const label =
    props.showLabel !== true
      ? null
      : props.labelType === "custom"
        ? props.customLabel
        : props.labelType === "percentage"
          ? `${percentage}%`
          : (caption(props.labelText, u.widget, u.scope) ?? null);

  return (
    <div className={joinClasses("widget-progress-bar", "progress-bar-medium", "progress-bar-primary", u.className)} style={u.style}>
      <div
        className={joinClasses("progress", max < 1 && "widget-progress-bar-alert", clickable && "widget-progress-bar-clickable")}
        onClick={clickable && props.onClick !== undefined ? () => resolver.execute({ action: props.onClick!, widget: u.widget, scope: u.scope, property: "onClick" }) : undefined}
      >
        <div className="progress-bar" title={typeof label === "string" ? label : undefined} style={{ width: `${percentage}%` }}>
          {label}
        </div>
      </div>
      {error ? (
        <div className="alert alert-danger widget-progress-bar" role={undefined}>
          {error}
        </div>
      ) : null}
    </div>
  );
}
