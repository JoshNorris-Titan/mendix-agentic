/**
 * Test-only page content for the S3 popup shell: a vertical form in a data view with a Company text
 * box, Cancel and Save — the shape of a typical New/Edit page — placed with S2's library components
 * (the mirror) and with the real widgets (the oracle). SYNTHETIC: the page, entity and classes are
 * made-up names; the static data resolver serves the one attribute, so nothing comes from the app.
 */
import { ActionButton as MxActionButton } from "mendix/widgets/web/ActionButton";
import { Container as MxContainer } from "mendix/widgets/web/Container";
import { DataView as MxDataView } from "mendix/widgets/web/DataView";
import { FormGroup as MxFormGroup } from "mendix/widgets/web/FormGroup";
import { TextBox as MxTextBox } from "mendix/widgets/web/TextBox";
import type { ReactElement, ReactNode } from "react";
import { ActionButton, Container, DataView, TextBox } from "../../../../src/components/index.ts";
import type { StaticDataSpec } from "../../../../src/context.ts";
import * as S from "../../../golden/stubs.ts";

const mxContainer = (name: string, cls: string, content: ReactElement[], extra: Record<string, unknown> = {}) => (
  <MxContainer key={name} class={`mx-name-${name}${cls ? ` ${cls}` : ""}`} renderMode="div" content={content} ariaHidden={false} {...extra} />
);

// --------------------------------------------------------------------- a New/Edit form

export const CUSTOMER_NEWEDIT_PAGE = "Sample.Customer_NewEdit";
export const CUSTOMER_NEWEDIT_TITLE = "Customer New Edit";

export const CUSTOMER_DATA: StaticDataSpec = {
  attributes: { "Sample.Customer.CompanyName": { value: "Acme Ltd", displayValue: "Acme Ltd", maxLength: 200 } },
};

const CUSTOMER_SOURCE = {
  $Type: "Pages$DataViewSource",
  entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "Sample.Customer" },
  sourceVariable: { $Type: "Pages$PageVariable", pageParameter: "Customer", useAllPages: false },
  forceFullObjects: false,
};

export function CustomerNewEditContent(): ReactNode {
  return (
    <Container name="cntPage" class="sample-stack sample-page">
      <DataView
        name="dataView1"
        labelWidth={0}
        dataSource={CUSTOMER_SOURCE}
        footer={
          <>
            <ActionButton name="actionButton2" action={{ $Type: "Pages$CancelChangesClientAction", closePage: true }}>
              Cancel
            </ActionButton>
            <ActionButton name="actionButton1" class="sample-float-right" buttonStyle="Primary" action={{ $Type: "Pages$SaveChangesClientAction", closePage: true }}>
              Save
            </ActionButton>
          </>
        }
      >
        <TextBox name="textBox1" attribute="Sample.Customer.CompanyName" label="Company" />
      </DataView>
    </Container>
  );
}

export function oracleCustomerNewEditContent(page: string): ReactElement[] {
  const wid = (name: string) => `p.${page}.${name}`;
  const button = (name: string, cls: string, style: string, caption: string) => (
    <MxActionButton
      key={name}
      buttonId={wid(name)}
      class={`mx-name-${name}${cls ? ` ${cls}` : ""}`}
      renderType="button"
      buttonClass={style}
      caption={S.text(caption)}
      tooltip={S.text("")}
      action={S.action()}
    />
  );
  return [
    mxContainer("cntPage", "sample-stack sample-page", [
      <MxDataView
        key="dv"
        {...S.dataViewProps()}
        class="mx-name-dataView1 form-vertical"
        hideFooter={false}
        body={[
          <MxFormGroup
            key="fg"
            {...S.formGroupProps({ orientation: "vertical" })}
            class="mx-name-textBox1 mx-textbox"
            caption={S.text("Company")}
            labelFor={wid("textBox1")}
            control={[<MxTextBox key="tb" {...S.textBoxProps(S.editable("Acme Ltd"), { id: wid("textBox1"), maxLength: 200 })} />]}
          />,
        ]}
        footer={[button("actionButton2", "", "btn-default", "Cancel"), button("actionButton1", "sample-float-right", "btn-primary", "Save")]}
      />,
    ]),
  ];
}
