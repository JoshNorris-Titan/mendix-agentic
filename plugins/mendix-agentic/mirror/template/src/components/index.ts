/**
 * The mirror's component library — one component per Studio Pro widget. Pages (S5) and the
 * translator (S6) import from here only.
 *
 * Marketplace widgets (S3, ./marketplace/): `Badge`, `Image`, `Tooltip`, (M5 P3) `FileUploader`, and
 * — for the login page — `AccessibilityHelper` and `ToggleShowPassword`
 * and `ProgressBar` — exported below.
 * Composites (S8, ./composites/): `Datagrid` + its four filters, `Gallery`, `Combobox` — each renders
 * the real pluggable widget through an adapter (./composites/index.ts). They were the names S2
 * reserved; `RESERVED_COMPONENTS` (checked by test/S2) now reserves nothing.
 * Core widgets read from the client (2026-10-14, measured on 11.12.2; the client's code is the same
 * on 11.15.0): `GroupBox`, `FileManager`, `StaticImageViewer`, `NavigationList`, `SnippetCall`
 * (a snippet's widgets, inlined), and the marketplace `HTMLElement`.
 * The app's own widgets (./app/index.ts → APP_WIDGETS, app content) are re-exported at the end.
 */

// Captions (client templates)
export {
  resolveCaption,
  useCaptionResolver,
  type Caption,
  type CaptionTemplate,
  type CaptionParameter,
  type CaptionAttributeParameter,
  type CaptionExpressionParameter,
  type CaptionContext,
} from "./caption.ts";

// Tier 0
export { Container, type ContainerProps, type ContainerRenderMode, type OpaqueAction } from "./Container.tsx";
export { Text, EMPTY_CAPTION, TEXT_TAGS, type TextProps, type TextRenderMode } from "./Text.tsx";
export { Label, type LabelProps } from "./Label.tsx";
export { Visible, type VisibleProps } from "./Visible.tsx";

// Data containers
export { DataView, type DataViewProps, type Editability } from "./DataView.tsx";
export { ListView, type ListViewProps } from "./ListView.tsx";

// Inputs (each renders its own FormGroup)
export { TextBox, type TextBoxProps, type AutocompletePurpose } from "./TextBox.tsx";
export { TextArea, type TextAreaProps } from "./TextArea.tsx";
export { CheckBox, type CheckBoxProps, type LabelPosition } from "./CheckBox.tsx";
export { RadioButtonGroup, type RadioButtonGroupProps } from "./RadioButtonGroup.tsx";
export { DatePicker, datePickerMode, type DatePickerProps, type DatePickerMode } from "./DatePicker.tsx";
export type { InputProps, ReadOnlyStyle } from "./input.ts";

// Buttons and icons
export { ActionButton, type ActionButtonProps, type ButtonStyle, type RenderType, type ButtonAriaRole } from "./ActionButton.tsx";
export { Icon, ICON_COLLECTIONS, iconCollectionClass, type IconProps, type IconValue } from "./Icon.tsx";

// Tabs
export { TabContainer, TabPage, type TabContainerProps, type TabPageProps } from "./TabContainer.tsx";
export { GroupBox, type GroupBoxProps, type GroupBoxCollapsible, type GroupBoxHeaderMode } from "./GroupBox.tsx";

// Core widgets with no FormGroup of their own, and snippets
export { FileManager, type FileManagerProps, type FileManagerType } from "./FileManager.tsx";
export { StaticImageViewer, type StaticImageViewerProps, type StaticImageViewerUnit } from "./StaticImageViewer.tsx";
export { SnippetCall, type SnippetCallProps } from "./SnippetCall.tsx";
export { NavigationList, type NavigationListProps, type NavigationListItemSpec } from "./NavigationList.tsx";

// Marketplace widgets (S3)
export { Badge, type BadgeProps, type BadgeType } from "./marketplace/Badge.tsx";
export {
  Image,
  type ImageProps,
  type ImageDatasource,
  type ImageWidthUnit,
  type ImageHeightUnit,
  type ImageBoundUnit,
  type StaticImage,
} from "./marketplace/Image.tsx";
export { Tooltip, type TooltipProps } from "./marketplace/Tooltip.tsx";
export { FileUploader, acceptedFileTypes, fileInputStyle, type FileUploaderProps, type UploadMode } from "./marketplace/FileUploader.tsx";
export { HTMLElement, type HTMLElementProps } from "./marketplace/HTMLElement.tsx";
export { ProgressBar, progressPercentage, type ProgressBarProps, type ProgressBarType, type ProgressBarLabelType } from "./marketplace/ProgressBar.tsx";
export { AccessibilityHelper, type AccessibilityHelperProps, type AccessibilityAttribute } from "./marketplace/AccessibilityHelper.tsx";
export { ToggleShowPassword, resetTogglePasswordIds, DEFAULT_EYE_OPEN, DEFAULT_EYE_CLOSED, type ToggleShowPasswordProps } from "./marketplace/ToggleShowPassword.tsx";

// Composites (S8): the real pluggable widgets, fed by an adapter
export {
  Datagrid,
  Gallery,
  Combobox,
  DatagridTextFilter,
  DatagridNumberFilter,
  DatagridDateFilter,
  DatagridDropdownFilter,
  KeyboardShortcut,
  type DatagridProps,
  type GalleryProps,
  type ComboboxProps,
  type DatagridTextFilterProps,
  type DatagridNumberFilterProps,
  type DatagridDateFilterProps,
  type DatagridDropdownFilterProps,
  type KeyboardShortcutProps,
  type KeyboardShortcutEntry,
} from "./composites/index.ts";

// A widget the library does not reproduce yet (S6): a visible marker, found by the unresolved detector
export { Unmodelled, UNMODELLED_ATTR, UNMODELLED_SELECTOR, UNMODELLED_TEXT, type UnmodelledProps } from "./Unmodelled.tsx";

// Design properties (S6): the model encoding, and the classes / style they compile to
export {
  definitionsFor,
  designPropertiesFromModel,
  designPropertiesToModel,
  mergeDesignDefinitions,
  resolveDesignProperties,
  type DesignDefinition,
  type DesignDefinitions,
  type DesignOption,
  type DesignProperties,
  type DesignPropertyValue,
  type ResolvedDesign,
} from "./designProperties.ts";
export { DESIGN_DEFINITIONS } from "./designDefinitions.ts";

// Building blocks for other segments' widgets
export { FormGroup, ValidationMessage, type FormGroupProps, type Orientation } from "./FormGroup.tsx";
export { FormContext, DEFAULT_FORM, type FormSettings, type DataViewReadOnlyStyle } from "./form.ts";
export {
  IdScopeContext,
  joinClasses,
  useElementId,
  useUniversal,
  useWidgetRef,
  type RawProps,
  type ResolvedUniversal,
  type UniversalProps,
} from "./universal.ts";
export { systemText } from "./systemTexts.ts";

// The app's own widgets (app content; see ./app/index.ts)
export * from "./app/index.ts";

/** Component names reserved for other segments — none since S8 built the composites. */
export const RESERVED_COMPONENTS: Readonly<Record<string, readonly string[]>> = {};
