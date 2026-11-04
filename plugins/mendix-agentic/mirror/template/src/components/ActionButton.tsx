/**
 * ActionButton — Studio Pro *Action button* (Pages$ActionButton). Contract §3; golden:
 * mendix/widgets/web/ActionButton.js with the props the compiled pages pass.
 *
 * Render type Button:
 *   <button type="button" class="btn mx-button mx-name-X {class} btn-{style}" title="{tooltip}"
 *           [aria-label] [tabindex] [disabled] data-button-id="{widgetId}" data-disabled="false|true"
 *           [aria-disabled="true"]>{icon} {caption}</button>
 * Render type Link:
 *   <a class="mx-link mx-name-X {class}" href="#" role="{aria role}" title="{tooltip}" [aria-label]
 *      [tabindex] data-button-id="{widgetId}" data-disabled="false|true" [aria-disabled="true"]>{icon} {caption}</a>
 *
 * - There is always a literal space between icon and caption ("{icon} {caption}"), icon or not.
 * - *Button style* is ignored on a link (the real `renderLink` never reads it).
 * - *Aria role* (model `ariaRole`) is the link's `role`, lower-cased; a button has no role.
 * - `title` is always present (`""` with no tooltip); `aria-label` = the tooltip only when the
 *   caption is empty.
 * - Disabled = the action cannot execute (DataResolver.canExecute): a button gets `disabled`,
 *   `data-disabled="true"` and `aria-disabled="true"` at once; a link gets `tabindex="-1"`,
 *   `data-disabled="true"` and `aria-disabled="true"`. (`aria-disabled` after 1 s applies only to
 *   a disable-during-execution action that is executing — never observed: actions run
 *   synchronously.) With no action at all the button is never disabled.
 * - `href` is always "#": the real one reads an open-link action's address at runtime.
 * - A click RUNS the action (M5 P1): DataResolver.execute — save / cancel changes on the D6 session,
 *   a microflow or nanoflow through the flow registry (src/flows/registry.ts), a stub marked. A link's
 *   default navigation to "#" is prevented. The handler is not in the DOM: the markup is unchanged.
 * - Enter / Space on keydown runs it too, and both events are suppressed as the client's
 *   `suppressEvent` does: `e.preventDefault(), this.props.action && e.stopPropagation()` — so a
 *   button WITH an action never reaches a clickable container or list item behind it, and one
 *   without does (DIVERGENCES B8). The client's `shouldAllowBrowserDefault` (modifier-click on a
 *   link with a real address) never applies here: the mirror's href is always "#" (B5).
 */
import type { KeyboardEvent, MouseEvent, ReactNode, SyntheticEvent } from "react";
import { useDataResolver, type ModelJson } from "../context.ts";
import { useCaptionResolver, type Caption } from "./caption.ts";
import { Icon, type IconValue } from "./Icon.tsx";
import { joinClasses, useUniversal, type UniversalProps } from "./universal.ts";

/** Studio Pro *Button style* (ButtonStyle). */
export type ButtonStyle = "Default" | "Inverse" | "Primary" | "Info" | "Success" | "Warning" | "Danger";

/** Studio Pro *Render type* (RenderType). */
export type RenderType = "Button" | "Link";

/** Studio Pro *Aria role* (ButtonAriaRoleType). */
export type ButtonAriaRole =
  | "Button"
  | "Link"
  | "Checkbox"
  | "Radio"
  | "Tab"
  | "MenuItem"
  | "MenuItemCheckbox"
  | "MenuItemRadio"
  | "Option"
  | "Switch"
  | "TreeItem";

export interface ActionButtonProps extends UniversalProps {
  /** *Caption* (model `ct:caption`): plain text or a template with parameters. */
  children?: Caption;
  /** *Tooltip* (model `t:tooltip`). */
  tooltip?: string;
  /** *Icon*. */
  icon?: IconValue;
  /** *Render type*. Default "Button". */
  renderType?: RenderType;
  /** *Button style*. Default "Default". Ignored on a link, as in Mendix. */
  buttonStyle?: ButtonStyle;
  /** *Aria role*. Default "Button". Rendered on links only. */
  ariaRole?: ButtonAriaRole;
  /** *On click* action — the model's `action` JSON (`true` when only its presence matters). */
  action?: ModelJson | true;
  /** *Tab index*. The compiler passes it only when non-zero. */
  tabIndex?: number;
}

export function ActionButton(props: ActionButtonProps): ReactNode {
  const u = useUniversal(props, "Button");
  const resolver = useDataResolver();
  const resolveCaption = useCaptionResolver();
  if (!u.visible) return null;
  const disabled = props.action !== undefined && !resolver.canExecute({ action: props.action, widget: u.widget, scope: u.scope, property: "action" });
  const caption = resolveCaption(props.children, u.widget, u.scope) ?? "";
  const action = props.action;
  const suppressEvent = (e: SyntheticEvent) => {
    e.preventDefault();
    if (action !== undefined) e.stopPropagation();
  };
  const executeAction = () => {
    if (action !== undefined && !disabled) resolver.execute({ action, widget: u.widget, scope: u.scope, property: "action" });
  };
  const onClick = (e: MouseEvent) => {
    suppressEvent(e);
    executeAction();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    suppressEvent(e);
    executeAction();
  };
  const tooltip = props.tooltip ?? "";
  const tabIndex = props.tabIndex ? props.tabIndex : undefined;
  const common = {
    style: u.style,
    title: tooltip,
    ...(!caption && tooltip ? { "aria-label": tooltip } : {}),
    "data-button-id": u.widget.widgetId,
    "data-disabled": disabled,
    ...(disabled ? { "aria-disabled": true } : {}),
    onClick,
    onKeyDown,
  };
  const content = (
    <>
      {props.icon !== undefined ? <Icon icon={props.icon} /> : null}
      {" "}
      {caption}
    </>
  );
  if ((props.renderType ?? "Button") === "Link") {
    return (
      <a
        className={joinClasses("mx-link", u.className)}
        href="#"
        role={(props.ariaRole ?? "Button").toLowerCase()}
        tabIndex={disabled ? -1 : tabIndex}
        {...common}
      >
        {content}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={joinClasses("btn", "mx-button", u.className, `btn-${(props.buttonStyle ?? "Default").toLowerCase()}`)}
      tabIndex={tabIndex}
      disabled={disabled}
      {...common}
    >
      {content}
    </button>
  );
}
