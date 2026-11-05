/**
 * S3 — two marketplace widgets a login page typically uses (Toggle show password, Accessibility
 * helper), each golden against its real `.mjs` from this app's build. In an app whose build does not
 * have a widget, its cases are NOT RUN (vite.config.ts → missingCheckoutWidgets).
 *
 * Both are UNUSUAL: neither renders anything where it sits, so neither could be golden-tested the
 * way Badge and Tooltip are. What they do is act on OTHER elements — so each case here renders the
 * SYNTHETIC surroundings the widget acts on (a password box; a button with no accessible name) and compares
 * the DOM that comes out of them, oracle against mirror, with S0's four negative controls.
 *
 * Without this file the two shipped unverified while their own headers said `Golden: …mjs`, which is
 * the project's one standing claim about every widget component.
 */
import ToggleShowPassword from "@checkout/deployment/web/widgets/incentro/toggleshowpassword/ToggleShowPassword.mjs";
import AccessibilityHelper from "@checkout/deployment/web/widgets/com/mendix/widget/web/accessibilityhelper/AccessibilityHelper.mjs";
import type { ComponentType, ReactNode } from "react";
import {
  AccessibilityHelper as MirrorAccessibilityHelper,
  DEFAULT_EYE_CLOSED,
  DEFAULT_EYE_OPEN,
  ToggleShowPassword as MirrorToggleShowPassword,
} from "../../../src/components/marketplace/index.ts";
import { goldenS3, mirror, stubEvaluator } from "./env.tsx";

const Real = ToggleShowPassword as unknown as ComponentType<Record<string, unknown>>;
const RealA11y = AccessibilityHelper as unknown as ComponentType<Record<string, unknown>>;

/** The password field the widget hunts for, as a login page's form group holds it. */
const passwordField = (widget: ReactNode) => (
  <div className="form-group mx-name-textBox2">
    <input className="form-control" type="password" />
    {widget}
  </div>
);

// ------------------------------------------------------- Toggle show password

// No *Eye open* / *Eye closed* set, so the widget's own bundled
// icons are used (`eyeOpen ? eyeOpen.value.uri : defaultEyeOpenIcon`).
goldenS3({
  name: "S3 ToggleShowPassword — bundled icons, beside a password box",
  oracle: () => passwordField(<Real />),
  mirror: () => mirror(passwordField(<MirrorToggleShowPassword name="toggleShowPassword1" />)),
});

// The same, with both images set — the model's static image references, already resolved to the
// compiled `img/…` URIs the page serves (src/data/images.ts).
goldenS3({
  name: "S3 ToggleShowPassword — both icons set (inferred)",
  oracle: () => passwordField(<Real eyeOpen={{ value: { uri: DEFAULT_EYE_OPEN } }} eyeClosed={{ value: { uri: DEFAULT_EYE_CLOSED } }} />),
  mirror: () => mirror(passwordField(<MirrorToggleShowPassword name="toggleShowPassword1" eyeOpen={DEFAULT_EYE_OPEN} eyeClosed={DEFAULT_EYE_CLOSED} />)),
});

// No password box anywhere: the widget finds nothing to attach to and the DOM is untouched.
goldenS3({
  name: "S3 ToggleShowPassword — nothing to attach to (inferred)",
  oracle: () => (
    <div className="form-group">
      <input className="form-control" type="text" />
      <Real />
    </div>
  ),
  mirror: () =>
    mirror(
      <div className="form-group">
        <input className="form-control" type="text" />
        <MirrorToggleShowPassword name="toggleShowPassword1" />
      </div>,
    ),
});

// ------------------------------------------------------- Accessibility helper

/**
 * The oracle's *Attributes list* entry. The client wraps a TextProperty and an ExpressionProperty
 * as DynamicValues, so both *Value* and *Condition* arrive as `{ status, value }` — which is what
 * the widget reads (`"available"===e.condition.status`).
 */
const a11yAttr = (value: string, condition: boolean) => ({
  attribute: "aria-label",
  valueSourceType: "text",
  valueText: { status: "available", value },
  attributeCondition: { status: "available", value: condition },
});

/** A login page's helper that labels the toggle the other widget injects. */
const LABEL = { $Type: "CustomWidgets$WidgetObject", attribute: "aria-label", valueSourceType: "text" as const, valueText: "Show password", attributeCondition: "true" };

goldenS3({
  name: "S3 AccessibilityHelper — a literal aria-label on a matched target",
  oracle: () => (
    <RealA11y
      targetSelector="button"
      attributesList={[a11yAttr("Show password", true)]}
      content={<button type="button" className="toggle-password-button" />}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorAccessibilityHelper name="ahPwdToggleA11y" targetSelector="button" attributesList={[LABEL]}>
        <button type="button" className="toggle-password-button" />
      </MirrorAccessibilityHelper>,
      { evaluator: stubEvaluator({ true: true }) },
    ),
});

goldenS3({
  name: "S3 AccessibilityHelper — a false condition REMOVES the attribute (inferred)",
  oracle: () => (
    <RealA11y
      targetSelector="button"
      attributesList={[a11yAttr("Show password", false)]}
      content={<button type="button" aria-label="stale" className="toggle-password-button" />}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorAccessibilityHelper name="ahPwdToggleA11y" targetSelector="button" attributesList={[{ ...LABEL, attributeCondition: "false" }]}>
        <button type="button" aria-label="stale" className="toggle-password-button" />
      </MirrorAccessibilityHelper>,
      { evaluator: stubEvaluator({ false: false }) },
    ),
});

goldenS3({
  name: "S3 AccessibilityHelper — a selector that matches nothing leaves the DOM alone (inferred)",
  oracle: () => (
    <RealA11y
      targetSelector=".nothing-here"
      attributesList={[a11yAttr("Show password", true)]}
      content={<button type="button" className="toggle-password-button" />}
    />
  ),
  mirror: () =>
    mirror(
      <MirrorAccessibilityHelper name="ahPwdToggleA11y" targetSelector=".nothing-here" attributesList={[LABEL]}>
        <button type="button" className="toggle-password-button" />
      </MirrorAccessibilityHelper>,
      { evaluator: stubEvaluator({ true: true }) },
    ),
});
