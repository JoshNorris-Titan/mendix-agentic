/**
 * Test-only page content for the S3 shells (SYNTHETIC: made-up pages, entity and classes):
 *
 * - Home-like: a title and two cards (a container with a heading and a paragraph each), the shape
 *   of a typical landing page; the Atlas layouts' Main content.
 * - New/Edit-like, for the popup shell: a vertical form in a data view with a Company text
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
import { ActionButton, Container, DataView, Text, TextBox } from "../../../../src/components/index.ts";
import type { StaticDataSpec } from "../../../../src/context.ts";
import * as S from "../../../golden/stubs.ts";

// ------------------------------------------------------------------------------ Home-like

export const HOME_PAGE = "Sample.Home";

/** The cards' `onClickAction`, as in the model JSON. */
const openPage = (page: string) => ({
  $Type: "Pages$PageClientAction",
  pageSettings: { $Type: "Pages$PageSettings", parameterMappings: [], page },
  pagesForSpecializations: [],
  disabledDuringExecution: true,
});

function MirrorCard(p: { cnt: string; card: string; title: string; titleName: string; desc: string; descName: string; page: string }): ReactNode {
  return (
    <Container name={p.cnt} class="col-card">
      <Container name={p.card} class="card" onClickAction={openPage(p.page)}>
        <Text name={p.titleName} renderMode="H3">
          {p.title}
        </Text>
        <Text name={p.descName} renderMode="Paragraph">
          {p.desc}
        </Text>
      </Container>
    </Container>
  );
}

const CARDS = [
  {
    cnt: "cntCardOne",
    card: "cardOne",
    titleName: "lblCardOne",
    title: "First card",
    descName: "txtCardOneDesc",
    desc: "A card with a title and a line of description.",
    page: "Sample.Page_One",
  },
  {
    cnt: "cntCardTwo",
    card: "cardTwo",
    titleName: "lblCardTwo",
    title: "Second card",
    descName: "txtCardTwoDesc",
    desc: "Another card, to show two side by side.",
    page: "Sample.Page_Two",
  },
] as const;

export function HomeContent(): ReactNode {
  return (
    <Container name="cntPage" class="page-stack">
      <Text name="lblPageTitle" renderMode="H1">
        Welcome
      </Text>
      <Container name="cntCards" class="card-grid">
        {CARDS.map((c) => (
          <MirrorCard key={c.card} {...c} />
        ))}
      </Container>
    </Container>
  );
}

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
