/**
 * S2 matrix — each input × {vertical, horizontal N=3, horizontal no-caption, read-only-text,
 * read-only-control, invalid}, against the real FormGroup.js composed with the real control, the
 * way the compiled pages compose them:
 *
 *   <$FormGroup class="mx-name-X {type class}" control={[<$Control id=… readOnlyStyle="control|text" …/>]}
 *               caption=… labelFor=… orientation="vertical|horizontal" width={N} hasError=… />
 *
 * Control props are copied from real compiled pages (Main.Customer_NewEdit.textBox1,
 * Main.AssignmentAttachment_Upload.textArea2, Core.Account_Edit.checkBox1,
 * Main.Assignment_NewEdit.dpStartDate, the Email_Connector radio groups), values from stubs.ts.
 *
 * The mirror gets the same situation the way a page would: the form settings a DataView passes
 * down (FormContext), model properties on the input, and the attribute's state from a static
 * DataResolver. Read-only comes from the input's *Editable* = "Never"; read-only-text inherits
 * the DataView's read-only style Text, read-only-control overrides it with the input's own
 * "Control".
 */
import { CheckBox as MxCheckBox } from "mendix/widgets/web/CheckBox";
import { DatePicker as MxDatePicker } from "mendix/widgets/web/DatePicker";
import { FormGroup as MxFormGroup } from "mendix/widgets/web/FormGroup";
import { RadioButtonGroup as MxRadio } from "mendix/widgets/web/RadioButtonGroup";
import { TextArea as MxTextArea } from "mendix/widgets/web/TextArea";
import { TextBox as MxTextBox } from "mendix/widgets/web/TextBox";
import type { ReactElement } from "react";
import { CheckBox, DatePicker, RadioButtonGroup, TextArea, TextBox, type ReadOnlyStyle } from "../../src/components/index.ts";
import type { FormSettings } from "../../src/components/form.ts";
import type { AttributeState } from "../../src/context.ts";
import { golden } from "../golden/harness.ts";
import * as S from "../golden/stubs.ts";
import { mirror, stubEvaluator, wid } from "./env.tsx";

type Case = "vertical" | "horizontal N=3" | "horizontal no-caption" | "read-only-text" | "read-only-control" | "invalid";
const CASES: readonly Case[] = ["vertical", "horizontal N=3", "horizontal no-caption", "read-only-text", "read-only-control", "invalid"];

interface Situation {
  form: FormSettings;
  horizontal: boolean;
  caption: boolean;
  readOnly: boolean;
  /** What the compiler passes the control. */
  compiledReadOnlyStyle: "control" | "text";
  /** The input's own model props. */
  inputReadOnlyStyle?: ReadOnlyStyle;
  validation?: string;
}

function situation(c: Case): Situation {
  const vertical: FormSettings = { labelWidth: 0, readOnlyStyle: "Control", editable: true };
  switch (c) {
    case "vertical":
      return { form: vertical, horizontal: false, caption: true, readOnly: false, compiledReadOnlyStyle: "control" };
    case "horizontal N=3":
      return { form: { ...vertical, labelWidth: 3 }, horizontal: true, caption: true, readOnly: false, compiledReadOnlyStyle: "control" };
    case "horizontal no-caption":
      return { form: { ...vertical, labelWidth: 3 }, horizontal: true, caption: false, readOnly: false, compiledReadOnlyStyle: "control" };
    case "read-only-text":
      return { form: { ...vertical, readOnlyStyle: "Text" }, horizontal: false, caption: true, readOnly: true, compiledReadOnlyStyle: "text" };
    case "read-only-control":
      return {
        form: { ...vertical, readOnlyStyle: "Text" },
        horizontal: false,
        caption: true,
        readOnly: true,
        compiledReadOnlyStyle: "control",
        inputReadOnlyStyle: "Control",
      };
    case "invalid":
      return { form: vertical, horizontal: false, caption: true, readOnly: false, compiledReadOnlyStyle: "control", validation: "This field is required." };
  }
}

interface InputSpec {
  widget: string;
  name: string;
  caption: string;
  /** The FormGroup class the compiler emits (after mx-name-X). */
  groupClass: string;
  /** Whether the caption is the FormGroup's (false: the control renders it — CheckBox AfterControl). */
  captionOnGroup?: boolean;
  state: (s: Situation) => AttributeState;
  oracleControl: (s: Situation, id: string) => ReactElement;
  mirrorInput: (common: { name: string; label?: string; editable?: "Never"; readOnlyStyle?: ReadOnlyStyle }) => ReactElement;
  attribute: string;
}

function register(spec: InputSpec, c: Case, override?: Partial<Situation>) {
  const s = { ...situation(c), ...override };
  const id = wid(spec.name);
  const onGroup = spec.captionOnGroup ?? true;
  golden({
    name: `S2 ${spec.widget} ${c}`,
    oracle: () => (
      <MxFormGroup
        {...S.formGroupProps({ orientation: s.horizontal ? "horizontal" : "vertical", width: 3, hasError: S.dynamic(!!s.validation) })}
        class={`mx-name-${spec.name} ${spec.groupClass}`}
        {...(s.caption && onGroup ? { caption: S.text(spec.caption), labelFor: id } : {})}
        control={[spec.oracleControl(s, id)]}
      />
    ),
    mirror: () =>
      mirror(
        spec.mirrorInput({
          name: spec.name,
          ...(s.caption ? { label: spec.caption } : {}),
          ...(s.readOnly ? { editable: "Never" as const } : {}),
          ...(s.inputReadOnlyStyle ? { readOnlyStyle: s.inputReadOnlyStyle } : {}),
        }),
        { form: s.form, data: { attributes: { [spec.attribute]: spec.state(s) } } },
      ),
  });
}

// ------------------------------------------------------------------------------- TextBox

const textBox: InputSpec = {
  widget: "TextBox",
  name: "textBox1",
  caption: "Company",
  groupClass: "mx-textbox",
  attribute: "Main.Customer.CompanyName",
  state: (s) => ({ value: "Acme Ltd", displayValue: "Acme Ltd", maxLength: 200, validation: s.validation }),
  oracleControl: (s, id) => (
    <MxTextBox
      key={id}
      {...S.textBoxProps(S.editable("Acme Ltd", { readOnly: s.readOnly, validation: s.validation }), {
        id,
        readOnlyStyle: s.compiledReadOnlyStyle,
        maxLength: 200,
      })}
    />
  ),
  mirrorInput: (p) => <TextBox {...p} attribute="Main.Customer.CompanyName" />,
};
for (const c of CASES) register(textBox, c);

// Placeholder, password and screen-reader label, beyond the matrix.
golden({
  name: "S2 TextBox password with placeholder and screen-reader label",
  oracle: () => (
    <MxFormGroup
      {...S.formGroupProps({ orientation: "vertical" })}
      class="mx-name-txtPassword mx-textbox"
      caption={S.text("Password")}
      labelFor={wid("txtPassword")}
      control={[
        <MxTextBox
          key="c"
          {...S.textBoxProps(S.editable("secret"), {
            id: wid("txtPassword"),
            isPassword: true,
            placeholder: S.text("Enter your password"),
            ariaLabel: S.text("Your password"),
            ariaRequired: true,
            maxLength: 50,
          })}
        />,
      ]}
    />
  ),
  mirror: () =>
    mirror(
      <TextBox
        name="txtPassword"
        attribute="Administration.Account.Password"
        label="Password"
        isPasswordBox
        placeholder="Enter your password"
        screenReaderLabel="Your password"
        ariaRequired
        maxLengthCode={50}
      />,
      { data: { attributes: { "Administration.Account.Password": { value: "secret", displayValue: "secret" } } } },
    ),
});

// ------------------------------------------------------------------------------ TextArea

const NOTES = "Two lines\nof notes";
const textArea: InputSpec = {
  widget: "TextArea",
  name: "textArea2",
  caption: "Notes",
  groupClass: "mx-textarea",
  attribute: "Main.ExpenseReport.Notes",
  state: (s) => ({ value: NOTES, displayValue: NOTES, validation: s.validation }),
  oracleControl: (s, id) => (
    <MxTextArea
      key={id}
      id={id}
      inputValue={S.editable(NOTES, { readOnly: s.readOnly, validation: s.validation })}
      numberOfLines={5}
      autoGrow={false}
      placeholder={S.text("")}
      readOnlyStyle={s.compiledReadOnlyStyle}
      submitWhileEditing={false}
      submitDelay={300}
    />
  ),
  mirrorInput: (p) => <TextArea {...p} attribute="Main.ExpenseReport.Notes" />,
};
for (const c of CASES) register(textArea, c);

golden({
  name: "S2 TextArea with max length and counter message",
  oracle: () => (
    <MxFormGroup
      {...S.formGroupProps({ orientation: "vertical" })}
      class="mx-name-txtRejectionComment mx-textarea dangertextarea"
      caption={S.text("Comment")}
      labelFor={wid("txtRejectionComment")}
      control={[
        <MxTextArea
          key="c"
          id={wid("txtRejectionComment")}
          inputValue={S.editable("Hours do not match")}
          numberOfLines={3}
          autoGrow={false}
          placeholder={S.text("Why?")}
          readOnlyStyle="control"
          submitWhileEditing={false}
          submitDelay={300}
          maxLength={25}
          counterMessage={S.text("{1} of {2} characters")}
          textTooLongMessage={S.text("Too long")}
        />,
      ]}
    />
  ),
  mirror: () =>
    mirror(
      <TextArea
        name="txtRejectionComment"
        class="dangertextarea"
        attribute="Main.AssignmentEntry.RejectionComment"
        label="Comment"
        numberOfLines={3}
        placeholder="Why?"
        maxLengthCode={25}
        counterMessage="{1} of {2} characters"
      />,
      { data: { attributes: { "Main.AssignmentEntry.RejectionComment": { value: "Hours do not match", displayValue: "Hours do not match" } } } },
    ),
});

// ------------------------------------------------------------------------------ CheckBox

const yesNo: S.StubFormatter<boolean> = {
  format: (v) => (v === undefined ? "" : v ? "Yes" : "No"),
  parse: (s) => ({ valid: true, value: s === "Yes" }),
};
const checkBox: InputSpec = {
  widget: "CheckBox",
  name: "checkBox1",
  caption: "Blocked",
  groupClass: "mx-checkbox",
  attribute: "Administration.Account.Blocked",
  state: (s) => ({ value: true, displayValue: "Yes", validation: s.validation }),
  oracleControl: (s, id) => (
    <MxCheckBox
      key={id}
      id={id}
      value={S.editable(true, { readOnly: s.readOnly, validation: s.validation, formatter: yesNo })}
      readOnlyStyle={s.compiledReadOnlyStyle}
    />
  ),
  mirrorInput: (p) => <CheckBox {...p} attribute="Administration.Account.Blocked" />,
};
for (const c of CASES) register(checkBox, c);

// Label position "AfterControl": the FormGroup gets `label-after` and no label; the check box
// renders its own caption after the input (compiled: Email_Connector … checkBox1).
const checkBoxAfter: InputSpec = {
  ...checkBox,
  widget: "CheckBox AfterControl",
  name: "checkBox2",
  caption: "Receive Emails",
  groupClass: "mx-checkbox label-after",
  captionOnGroup: false,
  attribute: "Email_Connector.EmailProvider.ReceiveEmails",
  state: () => ({ value: false, displayValue: "No" }),
  oracleControl: (s, id) => (
    <MxCheckBox
      key={id}
      id={id}
      value={S.editable(false, { readOnly: s.readOnly, formatter: yesNo })}
      readOnlyStyle={s.compiledReadOnlyStyle}
      caption={S.text("Receive Emails")}
    />
  ),
  mirrorInput: (p) => <CheckBox {...p} labelPosition="AfterControl" attribute="Email_Connector.EmailProvider.ReceiveEmails" />,
};
register(checkBoxAfter, "vertical");

// ---------------------------------------------------------------------- RadioButtonGroup

const approvalFrom: S.StubFormatter<string> = {
  format: (v) => (v === "Manager" ? "Project manager" : v === "Customer" ? "Customer" : ""),
  parse: (s) => ({ valid: true, value: s }),
};
const radio: InputSpec = {
  widget: "RadioButtonGroup",
  name: "rbApprovalFrom",
  caption: "Approval from",
  groupClass: "mx-radiobuttons inline",
  attribute: "Main.Project.ApprovalFrom",
  state: (s) => ({
    value: "Manager",
    displayValue: "Project manager",
    validation: s.validation,
    universe: [
      { value: "Manager", caption: "Project manager" },
      { value: "Customer", caption: "Customer" },
    ],
  }),
  oracleControl: (s, id) => (
    <MxRadio
      key={id}
      id={id}
      value={S.editable("Manager", { readOnly: s.readOnly, validation: s.validation, universe: ["Manager", "Customer"], formatter: approvalFrom })}
      readOnlyStyle={s.compiledReadOnlyStyle}
    />
  ),
  mirrorInput: (p) => <RadioButtonGroup {...p} attribute="Main.Project.ApprovalFrom" />,
};
for (const c of CASES) register(radio, c);

// No value: the first option takes the tab stop.
register(
  {
    ...radio,
    widget: "RadioButtonGroup no value",
    name: "rbEmpty",
    state: () => ({ value: undefined, displayValue: "", universe: [{ value: "Manager", caption: "Project manager" }, { value: "Customer", caption: "Customer" }] }),
    oracleControl: (s, id) => (
      <MxRadio key={id} id={id} value={S.editable(undefined, { universe: ["Manager", "Customer"], formatter: approvalFrom })} readOnlyStyle={s.compiledReadOnlyStyle} />
    ),
  },
  "vertical",
);

// ---------------------------------------------------------------------------- DatePicker

const START = new Date(Date.UTC(2026, 0, 5, 12));
const dateFmt: S.StubFormatter<Date> = { ...S.dateFormatter(), format: () => "01/05/2026", getFormatPlaceholder: () => "mm/dd/yyyy" };
const datePicker: InputSpec = {
  widget: "DatePicker",
  name: "dpStartDate",
  caption: "Start date",
  groupClass: "mx-datepicker",
  attribute: "Main.Assignment.StartDate",
  state: (s) => ({ value: START, displayValue: "01/05/2026", formatPlaceholder: "mm/dd/yyyy", validation: s.validation }),
  oracleControl: (s, id) => (
    <MxDatePicker
      key={id}
      id={id}
      mode="date"
      showCalendarButton={true}
      inputValue={S.editable(START, { readOnly: s.readOnly, validation: s.validation, formatter: dateFmt, displayValue: "01/05/2026" })}
      placeholder={S.text("")}
      buttonLabel={S.text("Show date picker")}
      readOnlyStyle={s.compiledReadOnlyStyle}
    />
  ),
  mirrorInput: (p) => (
    <DatePicker {...p} attribute="Main.Assignment.StartDate" formattingInfo={{ dateFormat: "Custom", customDateFormat: "MM/dd/yyyy" }} />
  ),
};
for (const c of CASES) register(datePicker, c);

// Empty value, placeholder from the model.
register(
  {
    ...datePicker,
    widget: "DatePicker empty with placeholder",
    name: "dpEndDate",
    state: () => ({ value: undefined, displayValue: "", formatPlaceholder: "mm/dd/yyyy" }),
    oracleControl: (s, id) => (
      <MxDatePicker
        key={id}
        id={id}
        mode="date"
        showCalendarButton={true}
        inputValue={S.editable<Date>(undefined, { formatter: dateFmt, displayValue: "" })}
        placeholder={S.text("Pick a date")}
        buttonLabel={S.text("Show date picker")}
        readOnlyStyle={s.compiledReadOnlyStyle}
      />
    ),
    mirrorInput: (p) => <DatePicker {...p} attribute="Main.Assignment.StartDate" placeholder="Pick a date" />,
  },
  "vertical",
);

// ------------------------------------------------------------- captions with parameters
// A label and a placeholder are client templates (`ct:labelTemplate`, `ct:placeholderTemplate`):
// the compiler passes FormGroup `caption` / TextBox `placeholder` as the filled-in string.
golden({
  name: "S2 TextBox label and placeholder with parameters",
  oracle: () => (
    <MxFormGroup
      {...S.formGroupProps({ orientation: "vertical" })}
      class="mx-name-txtHours mx-textbox"
      caption={S.text("Hours for Jan 5")}
      labelFor={wid("txtHours")}
      control={[
        <MxTextBox
          key="c"
          {...S.textBoxProps(S.editable("7.5"), { id: wid("txtHours"), placeholder: S.text("Max 24"), ariaLabel: S.text("Hours, Monday") })}
        />,
      ]}
    />
  ),
  mirror: () =>
    mirror(
      <TextBox
        name="txtHours"
        attribute="Main.AssignmentEntry.Monday"
        label={{ template: "Hours for {1}", parameters: [{ attribute: "Main.Timesheet.StartDate", formattingInfo: { dateFormat: "Custom", customDateFormat: "MMM d" } }] }}
        placeholder={{ template: "Max {1}", parameters: [{ expression: "toString($Config/MaxDailyHours)" }] }}
        screenReaderLabel={{ template: "Hours, {1}", parameters: [{ expression: "'Monday'" }] }}
      />,
      {
        evaluator: stubEvaluator({ "toString($Config/MaxDailyHours)": "24", "'Monday'": "Monday" }),
        data: {
          attributes: {
            "Main.AssignmentEntry.Monday": { value: "7.5", displayValue: "7.5" },
            "Main.Timesheet.StartDate": { value: new Date(Date.UTC(2026, 0, 5)), displayValue: "Jan 5" },
          },
        },
      },
    ),
});
