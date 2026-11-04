/**
 * SidebarToggle — Atlas Core's *Sidebar toggle* widget (the client's own, `SidebarToggle` in
 * deployment/web/dist/chunks/Atlas_Core.OCH_UpdateUserLanguage-*.js, measured on 11.12.0). It is
 * the real ActionButton with a fixed action — flip the enclosing ScrollContainer's toggleable sidebar — and aria props:
 *
 *   <button type="button" class="btn mx-button mx-name-X {class} {buttonClass}" title="{tooltip}"
 *           aria-label="{tooltip, when the caption is empty}" data-button-id="{widgetId}" data-disabled="false"
 *           aria-haspopup="menu" aria-expanded="{open}" aria-controls="{scrollcontainerId}-toggleable">
 *     <span class="mx-icon-filled mx-icon-navigation-menu" aria-hidden="true"></span> {caption}
 *   </button>
 *
 * The open state is the ScrollContainer's (./ScrollContainer.tsx → SidebarToggleContext).
 */
import { useContext, useEffect, type ReactNode } from "react";
import { Icon, type IconValue } from "../components/Icon.tsx";
import { joinClasses, useUniversal, type UniversalProps } from "../components/universal.ts";
import { SidebarToggleContext } from "./ScrollContainer.tsx";

export interface SidebarToggleProps extends UniversalProps {
  /** The Bootstrap button class (`btn-primary`, `btn-default`) — appended after *Class*, as the client does. */
  buttonClass: string;
  /** *Tooltip*. */
  tooltip?: string;
  /** *Caption* (plain text). */
  caption?: string;
  icon?: IconValue;
}

export function SidebarToggle(props: SidebarToggleProps): ReactNode {
  const u = useUniversal(props);
  const toggle = useContext(SidebarToggleContext);
  const buttonId = u.widget.widgetId;
  const { setToggleButtonID } = toggle;
  useEffect(() => {
    setToggleButtonID(buttonId);
  }, [setToggleButtonID, buttonId]);
  if (!u.visible) return null;
  const tooltip = props.tooltip ?? "";
  const caption = props.caption ?? "";
  return (
    <button
      type="button"
      className={joinClasses("btn", "mx-button", u.className, props.buttonClass)}
      style={u.style}
      title={tooltip}
      aria-label={!caption && tooltip ? tooltip : undefined}
      data-button-id={buttonId}
      data-disabled={false}
      aria-haspopup="menu"
      aria-expanded={toggle.toggleStatus}
      aria-controls={`${toggle.scrollcontainerId}-toggleable`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.toggleAction();
      }}
    >
      {props.icon !== undefined ? <Icon icon={props.icon} /> : null}
      {` ${caption}`}
    </button>
  );
}
