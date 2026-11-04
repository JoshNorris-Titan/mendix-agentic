/**
 * S2 matrix — ActionButton ×{button+icon, button no icon, link, link with ignored style,
 * disabled}, plus a disabled link and an icon-only button with a tooltip.
 *
 * Oracle props are the compiled pages' (e.g. Main.Customer_NewEdit.actionButton1): buttonId =
 * the widget id, class "mx-name-X {class}", renderType "button"|"link", buttonClass "btn-{style}"
 * (passed for links too — and ignored), caption, tooltip, action, icon; `role` on links (the
 * model's ariaRole, lower-cased: 224 "button", 6 "link" across the compiled pages).
 */
import { ActionButton as MxActionButton } from "mendix/widgets/web/ActionButton";
import { ActionButton } from "../../src/components/index.ts";
import { golden } from "../golden/harness.ts";
import * as S from "../golden/stubs.ts";
import { mirror, stubEvaluator, wid } from "./env.tsx";

const SAVE_ACTION = { $Type: "Pages$SaveChangesClientAction", closePage: true, disabledDuringExecution: true };

golden({
  name: "S2 ActionButton button with icon",
  oracle: () => (
    <MxActionButton
      buttonId={wid("btnAdd")}
      class="mx-name-btnAdd"
      renderType="button"
      buttonClass="btn-success"
      caption={S.text("Add entry")}
      tooltip={S.text("")}
      action={S.action()}
      icon={S.icon("mx-icon-lined mx-icon-add")}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton name="btnAdd" buttonStyle="Success" icon="Atlas_Core.Atlas.add" action={SAVE_ACTION}>
        Add entry
      </ActionButton>,
    ),
});

golden({
  name: "S2 ActionButton button without icon",
  oracle: () => (
    <MxActionButton
      buttonId={wid("actionButton1")}
      class="mx-name-actionButton1 tt-float-right"
      renderType="button"
      buttonClass="btn-primary"
      caption={S.text("Save")}
      tooltip={S.text("")}
      action={S.action()}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton name="actionButton1" class="tt-float-right" buttonStyle="Primary" action={SAVE_ACTION}>
        Save
      </ActionButton>,
    ),
});

// ConsultantDashboard.btnWeekPrev: renderType Link, ariaRole Button, icon, tooltip, class btn-lg.
golden({
  name: "S2 ActionButton link",
  oracle: () => (
    <MxActionButton
      buttonId={wid("btnWeekPrev")}
      class="mx-name-btnWeekPrev btn-lg"
      renderType="link"
      buttonClass="btn-default"
      role="button"
      caption={S.text("")}
      tooltip={S.text("Go to the previous week")}
      action={S.action()}
      icon={S.icon("mx-icon-lined mx-icon-chevron-left")}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton
        name="btnWeekPrev"
        class="btn-lg"
        renderType="Link"
        tooltip="Go to the previous week"
        icon="Atlas_Core.Atlas.chevron-left"
        action={{ $Type: "Pages$CallNanoflowClientAction" }}
      />,
    ),
});

// Follow-up §9.2: link-rendered buttons carrying a style the link never renders.
golden({
  name: "S2 ActionButton link with ignored button style",
  oracle: () => (
    <MxActionButton
      buttonId={wid("lnkEdit")}
      class="mx-name-lnkEdit"
      renderType="link"
      buttonClass="btn-primary"
      role="link"
      caption={S.text("Edit")}
      tooltip={S.text("")}
      action={S.action()}
      icon={S.icon("mx-icon-filled mx-icon-pencil")}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton name="lnkEdit" renderType="Link" buttonStyle="Primary" ariaRole="Link" icon="Atlas_Core.Atlas_Filled.pencil" action={true}>
        Edit
      </ActionButton>,
    ),
});

golden({
  name: "S2 ActionButton disabled (action cannot execute)",
  oracle: () => (
    <MxActionButton
      buttonId={wid("btnSubmit")}
      class="mx-name-btnSubmit"
      renderType="button"
      buttonClass="btn-primary"
      caption={S.text("Submit")}
      tooltip={S.text("Submit this week")}
      action={S.action({ canExecute: false })}
      icon={S.icon("mx-icon-lined mx-icon-checkmark-circle")}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton name="btnSubmit" buttonStyle="Primary" tooltip="Submit this week" icon="Atlas_Core.Atlas.checkmark-circle" action={true}>
        Submit
      </ActionButton>,
      { data: { canExecute: false } },
    ),
});

golden({
  name: "S2 ActionButton disabled link",
  oracle: () => (
    <MxActionButton
      buttonId={wid("lnkRemind")}
      class="mx-name-lnkRemind"
      renderType="link"
      buttonClass="btn-default"
      role="button"
      caption={S.text("Remind")}
      tooltip={S.text("")}
      action={S.action({ canExecute: false })}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton name="lnkRemind" renderType="Link" action={true}>
        Remind
      </ActionButton>,
      { data: { canExecute: false } },
    ),
});

golden({
  name: "S2 ActionButton icon only, tooltip becomes aria-label, tab index 1",
  oracle: () => (
    <MxActionButton
      buttonId={wid("btnDelete")}
      class="mx-name-btnDelete"
      renderType="button"
      buttonClass="btn-danger"
      caption={S.text("")}
      tooltip={S.text("Delete")}
      tabIndex={1}
      action={S.action()}
      icon={S.icon("mx-icon-lined mx-icon-trash-can")}
    />
  ),
  mirror: () =>
    mirror(<ActionButton name="btnDelete" buttonStyle="Danger" tooltip="Delete" tabIndex={1} icon="Atlas_Core.Atlas.trash-can" action={true} />),
});

golden({
  name: "S2 ActionButton without an action is never disabled",
  oracle: () => (
    <MxActionButton buttonId={wid("btnNothing")} class="mx-name-btnNothing" renderType="button" buttonClass="btn-default" caption={S.text("Nothing")} tooltip={S.text("")} />
  ),
  mirror: () => mirror(<ActionButton name="btnNothing">Nothing</ActionButton>, { data: { canExecute: false } }),
});

// ---------------------------------------------------------------- captions with parameters
// The compiled caption is the template's literal pieces `+` the parameters; the real widget gets
// the resulting string. The mirror gets the model's template and a static resolver / stub evaluator.

golden({
  name: "S2 ActionButton caption with an attribute parameter",
  oracle: () => (
    <MxActionButton
      buttonId={wid("btnRemind")}
      class="mx-name-btnRemind"
      renderType="button"
      buttonClass="btn-default"
      caption={S.text("Remind (3 pending)")}
      tooltip={S.text("")}
      action={S.action()}
      icon={S.icon("mx-icon-lined mx-icon-alarm-bell")}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton name="btnRemind" icon="Atlas_Core.Atlas.alarm-bell" action={true}>
        {{ template: "Remind ({1} pending)", parameters: [{ attribute: "Main.ApprovalHelper.PendingCount", formattingInfo: { decimalPrecision: 0 } }] }}
      </ActionButton>,
      { data: { attributes: { "Main.ApprovalHelper.PendingCount": { value: 3, displayValue: "3" } } } },
    ),
});

golden({
  name: "S2 ActionButton link caption with an empty expression parameter",
  oracle: () => (
    <MxActionButton
      buttonId={wid("lnkWeek")}
      class="mx-name-lnkWeek"
      renderType="link"
      buttonClass="btn-default"
      role="button"
      caption={S.text("Week ")}
      tooltip={S.text("")}
      action={S.action()}
    />
  ),
  mirror: () =>
    mirror(
      <ActionButton name="lnkWeek" renderType="Link" action={true}>
        {{ template: "Week {1}", parameters: [{ expression: "$currentObject/WeekNumber" }] }}
      </ActionButton>,
      { evaluator: stubEvaluator({ "$currentObject/WeekNumber": "" }) },
    ),
});
