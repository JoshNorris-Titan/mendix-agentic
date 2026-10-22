/**
 * Ambient types for the REAL Mendix runtime modules the golden tests import.
 *
 * - `mendix/widgets/web/<Name>`: the core widgets in the Mendix install (Vite alias `mendix`).
 *   Each module exports one component named after its file; they are declared together here
 *   because a wildcard module cannot name its export per file. Props are untyped on purpose:
 *   the oracle is fed stub props (test/golden/stubs.ts) shaped like the runtime's, not the
 *   pluggable-widget typings.
 * - `mendix/filters/builders`: the real filter builders (a big.js identity probe uses `literal`).
 * - `@checkout/<path>`: a module in the checkout (Vite alias `@checkout`), e.g. a pluggable
 *   widget's `.mjs` under deployment/web/widgets. Pluggable widgets default-export the component.
 *
 * The `mendix` package in node_modules is the official typings; these patterns only apply where
 * it has no declaration.
 */
declare module "mendix/widgets/web/*" {
  import type { ComponentType } from "react";
  type Widget = ComponentType<any>;
  export const ActionButton: Widget;
  export const CheckBox: Widget;
  export const ConditionalVisibilityWrapper: Widget;
  export const Container: Widget;
  export const DataView: Widget;
  export const DatePicker: Widget;
  export const DatePickerWrapper: Widget;
  export const Div: Widget;
  export const EnumSelect: Widget;
  export const ErrorHandler: Widget;
  export const FileManager: Widget;
  export const FormGroup: Widget;
  export const Fragment: Widget;
  export const GroupBox: Widget;
  export const Header: Widget;
  export const Image: Widget;
  export const InlineText: Widget;
  export const Label: Widget;
  export const ListView: Widget;
  export const MaskedInput: Widget;
  export const MenuBar: Widget;
  export const NavigationList: Widget;
  export const NavigationTree: Widget;
  export const PageFragment: Widget;
  export const Placeholder: Widget;
  export const RadioButtonGroup: Widget;
  export const ReferenceSelector: Widget;
  export const RegisterLocalVariables: Widget;
  export const ScrollContainer: Widget;
  export const ScrollContainerRegion: Widget;
  export const SidebarToggle: Widget;
  export const SimpleMenuBar: Widget;
  export const TabContainer: Widget;
  export const Table: Widget;
  export const TableRow: Widget;
  export const Text: Widget;
  export const TextArea: Widget;
  export const TextBox: Widget;
  export const Title: Widget;
  export const UnsupportedWidget: Widget;
}

declare module "@checkout/*" {
  import type { ComponentType } from "react";
  const widget: ComponentType<any>;
  export default widget;
}
