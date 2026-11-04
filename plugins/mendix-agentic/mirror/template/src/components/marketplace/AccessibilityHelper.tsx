/**
 * AccessibilityHelper — the *Accessibility Helper* pluggable widget
 * (com.mendix.widget.web.accessibilityhelper.AccessibilityHelper). Golden:
 * deployment/web/widgets/com/mendix/widget/web/accessibilityhelper/AccessibilityHelper.mjs.
 *
 *   <div>{content}</div>
 *
 * A bare `<div>` — no class, no name, no attributes of its own. Everything it does is to OTHER
 * elements: it runs `targetSelector` inside itself and, for each attribute in *Attributes list*,
 * either sets it to the attribute's value or removes it, depending on that entry's *Condition*.
 * the app's login page uses it (`ahPwdToggleA11y`) to label the password toggle the other marketplace
 * widget injects, which has no accessible name of its own.
 *
 * WHAT IS REPRODUCED: the div, and the attributes — applied after the content has rendered, which
 * is what the client's effect does. A value whose *Value source* is an expression is evaluated by
 * the mirror's own evaluator, so `getCaption`-style values behave as they do everywhere else.
 *
 * WHAT IS NOT: the MutationObserver. The client keeps watching and re-applies an attribute that
 * something else changes, because the widget's whole job is to win against a widget that rewrites
 * its own DOM. The mirror applies them once per render, which is the same answer for a page that is
 * sitting still — and a page sitting still is what a screenshot is. A widget that rewrites an
 * attribute AFTER mount would keep it here and lose it in the app.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { useExpressionEvaluator } from "../../context.ts";
import { useUniversal, type UniversalProps } from "../universal.ts";

/** One entry of *Attributes list* (`CustomWidgets$WidgetObject`), by the model's own names. */
export interface AccessibilityAttribute {
  /** The model's own type tag, carried verbatim by the seeder. */
  $Type?: string;
  /** The attribute to set or remove, e.g. `aria-label`. */
  attribute: string;
  /** *Value source*: "text" or "expression" — which of the two below is read. */
  valueSourceType?: "text" | "expression";
  /** *Value* as a literal. */
  valueText?: string;
  /** *Value* as an expression, evaluated by the mirror's evaluator. */
  valueExpression?: string;
  /**
   * *Condition* — true sets the attribute, false removes it. An expression; on the app's login page both
   * entries are the literal `true`. The client also has a "loading" state (a value not yet
   * available), during which it applies nothing at all; the mirror has no loading.
   */
  attributeCondition?: string;
}

export interface AccessibilityHelperProps extends UniversalProps {
  /** *Target selector* — run inside this widget's own div. */
  targetSelector: string;
  /** *Attributes list*. */
  attributesList?: readonly AccessibilityAttribute[];
  /** *Tab index* — carried for round-trip; the widget's div carries none. */
  tabIndex?: number;
  /** *Editable* — carried for round-trip. */
  editable?: string;
  children?: ReactNode;
}

export function AccessibilityHelper(props: AccessibilityHelperProps): ReactNode {
  const u = useUniversal(props, "com.mendix.widget.web.accessibilityhelper.AccessibilityHelper");
  const host = useRef<HTMLDivElement | null>(null);
  const evaluator = useExpressionEvaluator();
  const list = props.attributesList ?? [];

  useEffect(() => {
    const root = host.current;
    if (!root) return;
    let targets: NodeListOf<Element>;
    try {
      targets = root.querySelectorAll(props.targetSelector);
    } catch (err) {
      // The client logs and carries on rather than throwing — an invalid selector is the modeller's
      // mistake, and it must not take the page down.
      console.error(`Accessibility Helper selector ${props.targetSelector} is not valid`, err);
      return;
    }
    for (const target of targets) {
      for (const entry of list) {
        const on =
          entry.attributeCondition === undefined ? true : evaluator.evaluate({ source: entry.attributeCondition, kind: "visible", widget: u.widget, scope: u.scope }) === true;
        if (!on) {
          target.removeAttribute(entry.attribute);
          continue;
        }
        const value =
          entry.valueSourceType === "expression" && entry.valueExpression !== undefined
            ? String(evaluator.evaluate({ source: entry.valueExpression, kind: "caption", widget: u.widget, scope: u.scope }))
            : entry.valueText;
        if (value !== undefined && value !== null) target.setAttribute(entry.attribute, String(value));
      }
    }
  });

  if (!u.visible) return null;
  return <div ref={host}>{props.children}</div>;
}
