/**
 * S2 matrix — DataView ×{horizontal, vertical, empty-message, footer}, plus the inheritance the
 * compiler performs: the DataView's label width, read-only style and editability reach the
 * inputs inside it (the oracle side spells out what the compiler emits for each input).
 *
 * Oracle props: compiled DataViews pass class "mx-name-X form-horizontal|form-vertical", object,
 * emptyMessage, body, and footer + hideFooter only when there are footer widgets. Never a
 * tabIndex — so never `data-focusindex` (Main.Customer_NewEdit.dataView1).
 */
import { ActionButton as MxActionButton } from "mendix/widgets/web/ActionButton";
import { DataView as MxDataView } from "mendix/widgets/web/DataView";
import { FormGroup as MxFormGroup } from "mendix/widgets/web/FormGroup";
import { Text as MxText } from "mendix/widgets/web/Text";
import { TextBox as MxTextBox } from "mendix/widgets/web/TextBox";
import { ActionButton, DataView, Text, TextBox } from "../../src/components/index.ts";
import { golden } from "../golden/harness.ts";
import * as S from "../golden/stubs.ts";
import { mirror, wid } from "./env.tsx";

const COMPANY = { "Main.Customer.CompanyName": { value: "Acme Ltd", displayValue: "Acme Ltd", maxLength: 200 } };
const CUSTOMER_SOURCE = { $Type: "Pages$DataViewSource", entityRef: { entity: "Main.Customer" }, sourceVariable: { pageParameter: "Customer" } };

function oracleTextBox(orientation: "vertical" | "horizontal", opts: { readOnly?: boolean; readOnlyStyle?: "control" | "text" } = {}) {
  return (
    <MxFormGroup
      key="fg"
      {...S.formGroupProps({ orientation, width: 3 })}
      class="mx-name-textBox1 mx-textbox"
      caption={S.text("Company")}
      labelFor={wid("textBox1")}
      control={[
        <MxTextBox
          key="tb"
          {...S.textBoxProps(S.editable("Acme Ltd", { readOnly: opts.readOnly ?? false }), {
            id: wid("textBox1"),
            maxLength: 200,
            readOnlyStyle: opts.readOnlyStyle ?? "control",
          })}
        />,
      ]}
    />
  );
}

// AssignmentAttachment_Upload.dataView1: labelWidth 3 → "form-horizontal", inputs horizontal width 3.
golden({
  name: "S2 DataView horizontal (labelWidth 3) with a TextBox",
  oracle: () => <MxDataView {...S.dataViewProps()} class="mx-name-dataView1 form-horizontal" body={[oracleTextBox("horizontal")]} />,
  mirror: () =>
    mirror(
      <DataView name="dataView1" labelWidth={3} dataSource={CUSTOMER_SOURCE}>
        <TextBox name="textBox1" attribute="Main.Customer.CompanyName" label="Company" />
      </DataView>,
      { data: { attributes: COMPANY } },
    ),
});

// Customer_NewEdit.dataView1: labelWidth 0 → "form-vertical", inputs vertical.
golden({
  name: "S2 DataView vertical (labelWidth 0) with a TextBox",
  oracle: () => <MxDataView {...S.dataViewProps()} class="mx-name-dataView1 form-vertical" body={[oracleTextBox("vertical")]} />,
  mirror: () =>
    mirror(
      <DataView name="dataView1" labelWidth={0} dataSource={CUSTOMER_SOURCE}>
        <TextBox name="textBox1" attribute="Main.Customer.CompanyName" label="Company" />
      </DataView>,
      { data: { attributes: COMPANY } },
    ),
});

golden({
  name: "S2 DataView empty message (no object)",
  oracle: () => (
    <MxDataView
      {...S.dataViewProps({ emptyMessage: S.text("No customer selected"), object: { status: "unavailable", value: undefined } })}
      class="mx-name-dvCustomer form-vertical card"
      body={[<MxText key="t" class="mx-name-txtTitle" renderMode="h3" caption={S.text("Customer")} />]}
    />
  ),
  mirror: () =>
    mirror(
      <DataView name="dvCustomer" class="card" labelWidth={0} dataSource={CUSTOMER_SOURCE} noEntityMessage="No customer selected">
        <Text name="txtTitle" renderMode="H3">
          Customer
        </Text>
      </DataView>,
      { data: { object: () => null } },
    ),
});

function footerButtons() {
  return [
    <MxActionButton
      key="b2"
      buttonId={wid("actionButton2")}
      class="mx-name-actionButton2"
      renderType="button"
      buttonClass="btn-default"
      caption={S.text("Cancel")}
      tooltip={S.text("")}
      action={S.action()}
    />,
    <MxActionButton
      key="b1"
      buttonId={wid("actionButton1")}
      class="mx-name-actionButton1 tt-float-right"
      renderType="button"
      buttonClass="btn-primary"
      caption={S.text("Save")}
      tooltip={S.text("")}
      action={S.action()}
    />,
  ];
}

function mirrorFooter() {
  return (
    <>
      <ActionButton name="actionButton2" action={{ $Type: "Pages$CancelChangesClientAction" }}>
        Cancel
      </ActionButton>
      <ActionButton name="actionButton1" class="tt-float-right" buttonStyle="Primary" action={{ $Type: "Pages$SaveChangesClientAction" }}>
        Save
      </ActionButton>
    </>
  );
}

// Customer_NewEdit.dataView1: footer Cancel + Save, hideFooter false.
golden({
  name: "S2 DataView with footer",
  oracle: () => (
    <MxDataView {...S.dataViewProps()} class="mx-name-dataView1 form-vertical" body={[oracleTextBox("vertical")]} hideFooter={false} footer={footerButtons()} />
  ),
  mirror: () =>
    mirror(
      <DataView name="dataView1" labelWidth={0} dataSource={CUSTOMER_SOURCE} footer={mirrorFooter()}>
        <TextBox name="textBox1" attribute="Main.Customer.CompanyName" label="Company" />
      </DataView>,
      { data: { attributes: COMPANY } },
    ),
});

golden({
  name: "S2 DataView with footer hidden (showFooter false)",
  oracle: () => <MxDataView {...S.dataViewProps()} class="mx-name-dataView1 form-vertical" body={[]} hideFooter={true} footer={footerButtons()} />,
  mirror: () => mirror(<DataView name="dataView1" labelWidth={0} dataSource={CUSTOMER_SOURCE} showFooter={false} footer={mirrorFooter()} />),
});

// Inheritance: DataView read-only style Text + editability Never → the compiler passes
// readOnlyStyle "text" and the input is read-only → `form-control-static`.
golden({
  name: "S2 DataView read-only style Text and editability Never reach the input",
  oracle: () => (
    <MxDataView {...S.dataViewProps()} class="mx-name-dataView1 form-horizontal" body={[oracleTextBox("horizontal", { readOnly: true, readOnlyStyle: "text" })]} />
  ),
  mirror: () =>
    mirror(
      <DataView name="dataView1" labelWidth={3} readOnlyStyle="Text" editability="Never" dataSource={CUSTOMER_SOURCE}>
        <TextBox name="textBox1" attribute="Main.Customer.CompanyName" label="Company" />
      </DataView>,
      { data: { attributes: COMPANY } },
    ),
});

// Editability Conditional, evaluated with the DataView's object in scope (a literal here).
golden({
  name: "S2 DataView editability Conditional (false) with read-only style Control",
  oracle: () => (
    <MxDataView {...S.dataViewProps()} class="mx-name-dataView1 form-vertical" body={[oracleTextBox("vertical", { readOnly: true, readOnlyStyle: "control" })]} />
  ),
  mirror: () =>
    mirror(
      <DataView name="dataView1" labelWidth={0} editability="Conditional" editabilityCondition="false" dataSource={CUSTOMER_SOURCE}>
        <TextBox name="textBox1" attribute="Main.Customer.CompanyName" label="Company" />
      </DataView>,
      { data: { attributes: COMPANY } },
    ),
});
