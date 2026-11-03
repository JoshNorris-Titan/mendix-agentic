/**
 * S2 matrix — tier 0: Container (every render mode, clickable, not executable, hidden for screen
 * readers), Text (every render mode, empty, captions with parameters), Label, Visible.
 *
 * Oracle props are the compiled pages' (class = "mx-name-X {class}", captions as DynamicValues,
 * `ariaHidden={false}` on every compiled Container, Label `id` from DerivedUniqueIdProperty).
 * Container: only renderMode "div" occurs in compiled output (2,143 of 2,143); the other nine
 * model values' oracles use the lower-cased tag the mirror infers. Text: Text/Paragraph/H1–H5
 * are verified against compiled pages; H6 is inferred.
 *
 * Parameterized captions: the real client evaluates the compiled caption expression (literal
 * pieces `+` parameters) and hands the widget the resulting string; the oracle gets that string.
 * The mirror gets the model's template + parameters and a stub evaluator / static resolver.
 * Each golden() case carries S0's four negative controls.
 */
import { ConditionalVisibilityWrapper as MxVisibility } from "mendix/widgets/web/ConditionalVisibilityWrapper";
import { Container as MxContainer } from "mendix/widgets/web/Container";
import { Label as MxLabel } from "mendix/widgets/web/Label";
import { Text as MxText } from "mendix/widgets/web/Text";
import { Container, Label, TEXT_TAGS, Text, Visible, type ContainerRenderMode, type TextRenderMode } from "../../src/components/index.ts";
import { golden } from "../golden/harness.ts";
import * as S from "../golden/stubs.ts";
import { mirror, stubEvaluator, wid } from "./env.tsx";

// ----------------------------------------------------------------------------- Container

const CONTAINER_MODES: readonly ContainerRenderMode[] = ["Div", "Section", "Article", "Header", "Footer", "Main", "Nav", "Aside", "Hgroup", "Address"];
for (const mode of CONTAINER_MODES) {
  golden({
    name: `S2 Container renderMode ${mode}${mode === "Div" ? "" : " (tag inferred)"}`,
    oracle: () => (
      <MxContainer
        class="mx-name-cntPage tt-stack tt-page"
        renderMode={mode.toLowerCase()}
        content={[<MxText key="t" class="mx-name-txtIn" renderMode="span" caption={S.text("Inside")} />]}
        ariaHidden={false}
      />
    ),
    mirror: () => (
      <Container name="cntPage" class="tt-stack tt-page" {...(mode === "Div" ? {} : { renderMode: mode })}>
        <Text name="txtIn">Inside</Text>
      </Container>
    ),
  });
}

golden({
  name: "S2 Container with style",
  oracle: () => <MxContainer class="mx-name-cntRow" renderMode="div" style={{ marginLeft: "4px" }} content={[]} ariaHidden={false} />,
  mirror: () => <Container name="cntRow" renderMode="Div" style={{ marginLeft: "4px" }} />,
});

// Main.Reports.cardReportMonthlyHours: a clickable card (onClickAction = a PageClientAction).
golden({
  name: "S2 Container clickable (onClickAction)",
  oracle: () => <MxContainer class="mx-name-cardReportMonthlyHours cardhover card15pxpad" renderMode="div" onClick={S.action()} content={[]} ariaHidden={false} />,
  mirror: () => (
    <Container name="cardReportMonthlyHours" class="cardhover card15pxpad" onClickAction={{ $Type: "Pages$PageClientAction", page: "Main.Report_MonthlyHours" }} />
  ),
});

golden({
  name: "S2 Container click action that cannot execute is not clickable",
  oracle: () => <MxContainer class="mx-name-cardLocked card" renderMode="div" onClick={S.action({ canExecute: false })} content={[]} ariaHidden={false} />,
  mirror: () => mirror(<Container name="cardLocked" class="card" onClickAction={true} />, { data: { canExecute: false } }),
});

golden({
  name: "S2 Container screenReaderHidden (true case inferred)",
  oracle: () => <MxContainer class="mx-name-cntDecor" renderMode="div" content={[]} ariaHidden={true} />,
  mirror: () => <Container name="cntDecor" screenReaderHidden />,
});

// ---------------------------------------------------------------------------------- Text

const TEXT_MODES = Object.keys(TEXT_TAGS) as TextRenderMode[];
for (const mode of TEXT_MODES) {
  golden({
    name: `S2 Text renderMode ${mode} → ${TEXT_TAGS[mode]}${mode === "H6" ? " (inferred)" : ""}`,
    oracle: () => <MxText class="mx-name-text1 secondarycolor" renderMode={TEXT_TAGS[mode]} caption={S.text("Entry Details")} />,
    mirror: () => (
      <Text name="text1" class="secondarycolor" {...(mode === "Text" ? {} : { renderMode: mode })}>
        Entry Details
      </Text>
    ),
  });
}

golden({
  name: "S2 Text empty caption",
  oracle: () => <MxText class="mx-name-txtEmpty" renderMode="span" caption={S.text("")} />,
  mirror: () => <Text name="txtEmpty" />,
});

// Main.ConsultantDashboard.txtWeekRange: "{1} · {2} – {3}" — an expression, an attribute
// (StartDate, custom "MMM d") and another expression. The compiled caption is
// `{1} + " · " + _format($currentObject/StartDate, {custom "MMM d"}) + " – " + {3}`.
const WEEK_RANGE_1 = "if $currentObject/StartDate <= [%CurrentDateTime%] then 'This week' else 'Later'";
const WEEK_RANGE_3 = "formatDateTime($currentObject/EndDate, 'd')";
golden({
  name: "S2 Text caption with parameters (expression, attribute, expression)",
  oracle: () => <MxText class="mx-name-txtWeekRange text-center" renderMode="span" caption={S.text("This week · Jan 5 – 11")} />,
  mirror: () =>
    mirror(
      <Text name="txtWeekRange" class="text-center">
        {{
          template: "{1} · {2} – {3}",
          parameters: [
            { expression: WEEK_RANGE_1 },
            { attribute: "Main.Timesheet.StartDate", formattingInfo: { dateFormat: "Custom", customDateFormat: "MMM d" } },
            { expression: WEEK_RANGE_3 },
          ],
        }}
      </Text>,
      {
        evaluator: stubEvaluator({ [WEEK_RANGE_1]: "This week", [WEEK_RANGE_3]: "11" }),
        data: { attributes: { "Main.Timesheet.StartDate": { value: new Date(Date.UTC(2026, 0, 5)), displayValue: "Jan 5" } } },
      },
    ),
});

// "{1}" with one empty string attribute compiles to `$currentObject/Name` — the widget gets an
// undefined value and InlineText renders U+00A0; the mirror's "" renders the same.
golden({
  name: "S2 Text caption {1} with an empty attribute (U+00A0)",
  oracle: () => <MxText class="mx-name-txtName" renderMode="span" caption={S.dynamic<string | undefined>(undefined)} />,
  mirror: () =>
    mirror(<Text name="txtName">{{ template: "{1}", parameters: [{ attribute: "Main.Customer.CompanyName" }] }}</Text>, {
      data: { attributes: { "Main.Customer.CompanyName": { value: undefined, displayValue: "" } } },
    }),
});

// An empty parameter leaves its slot empty; the literal pieces stay (client `+`: "" for empty).
golden({
  name: "S2 Text caption with an empty parameter keeps its literal pieces",
  oracle: () => <MxText class="mx-name-txtHours" renderMode="p" caption={S.text("Hours:  (week )")} />,
  mirror: () =>
    mirror(
      <Text name="txtHours" renderMode="Paragraph">
        {{ template: "Hours: {1} (week {2})", parameters: [{ attribute: "Main.Timesheet.TotalHours" }, { expression: "$currentObject/WeekLabel" }] }}
      </Text>,
      {
        evaluator: stubEvaluator({ "$currentObject/WeekLabel": "" }),
        data: { attributes: { "Main.Timesheet.TotalHours": { value: undefined, displayValue: "" } } },
      },
    ),
});

// --------------------------------------------------------------------------------- Label
// Core.Account_Edit.label4: class "mx-name-label4 alert alert-warning", style width 100%.

golden({
  name: "S2 Label with class and style",
  oracle: () => (
    <MxLabel id={wid("label4")} class="mx-name-label4 alert alert-warning" style={{ width: "100%" }} caption={S.text("Provisioned users may be overwritten.")} />
  ),
  mirror: () =>
    mirror(
      <Label name="label4" class="alert alert-warning" style={{ width: "100%" }}>
        Provisioned users may be overwritten.
      </Label>,
    ),
});

golden({
  name: "S2 Label empty caption (U+00A0)",
  oracle: () => <MxLabel id={wid("label1")} class="mx-name-label1" caption={S.text("")} />,
  mirror: () => mirror(<Label name="label1" />),
});

// ------------------------------------------------------------------------------- Visible

golden({
  name: "S2 Visible true",
  oracle: () => (
    <MxVisibility visible={S.dynamic(true)} contents={[<MxText key="t" class="mx-name-txtShown" renderMode="span" caption={S.text("Shown")} />]} />
  ),
  mirror: () => (
    <Visible name="txtShown" visible={true}>
      <Text name="txtShown">Shown</Text>
    </Visible>
  ),
});

golden({
  name: "S2 Visible false (renders nothing)",
  // The correct output is nothing; the oracle is already the real wrapper around the real Text.
  expectEmpty: true,
  oracle: () => (
    <MxVisibility visible={S.dynamic(false)} contents={[<MxText key="t" class="mx-name-txtHidden" renderMode="span" caption={S.text("Hidden")} />]} />
  ),
  mirror: () => (
    <Visible name="txtHidden" visible="false">
      <Text name="txtHidden">Hidden</Text>
    </Visible>
  ),
});
