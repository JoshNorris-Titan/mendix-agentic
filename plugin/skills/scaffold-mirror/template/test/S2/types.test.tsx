/**
 * S2 acceptance: `tsc` rejects an invalid enumeration value. Each `@ts-expect-error` below MUST
 * stay an error — if a prop type is loosened (e.g. to `string`), the directive becomes unused and
 * `npm run typecheck` fails. Enumeration props take the model's values (Pages$* JSON), not the
 * compiled/CSS spelling.
 */
import { describe, expect, it } from "vitest";
import { ActionButton, CheckBox, Container, DataView, Text, TextBox, type ButtonStyle } from "../../src/components/index.ts";

describe("enumeration props are typed with the model's values", () => {
  it("accepts every Studio Pro button style", () => {
    const styles: ButtonStyle[] = ["Default", "Inverse", "Primary", "Info", "Success", "Warning", "Danger"];
    expect(styles.map((s) => <ActionButton key={s} name="b" buttonStyle={s} />)).toHaveLength(7);
  });

  it("rejects invalid values (checked by tsc, not at runtime)", () => {
    const rejected = [
      // @ts-expect-error — "Blue" is not a Studio Pro button style.
      <ActionButton key="1" name="b" buttonStyle="Blue" />,
      // @ts-expect-error — the model's value is "Primary"; "primary" is only the compiled class suffix.
      <ActionButton key="2" name="b" buttonStyle="primary" />,
      // @ts-expect-error — render type is "Button" | "Link".
      <ActionButton key="3" name="b" renderType="button" />,
      // @ts-expect-error — a DataView's read-only style is "Control" | "Text" (no "Inherit").
      <DataView key="4" name="dv" labelWidth={0} readOnlyStyle="Inherit" />,
      // @ts-expect-error — an input's read-only style is "Inherit" | "Control" | "Text".
      <TextBox key="5" name="tb" attribute="A" readOnlyStyle="text" />,
      // @ts-expect-error — label position is "Default" | "BeforeControl" | "AfterControl".
      <CheckBox key="6" name="cb" attribute="A" labelPosition="After" />,
      // @ts-expect-error — a DataView needs its label width (it IS the form orientation).
      <DataView key="7" name="dv" />,
    ];
    expect(rejected).toHaveLength(7);
  });

  it("rejects the old Container / Text props (compiled values and names) in favour of the model's", () => {
    const rejected = [
      // @ts-expect-error — Container render mode takes the model's value "Div", not the tag "div".
      <Container key="1" name="c" renderMode="div" />,
      // @ts-expect-error — a Container (Pages$DivContainer) can never be a heading; that is a Text.
      <Container key="2" name="c" renderMode="h1" />,
      // @ts-expect-error — renamed to the model's `onClickAction`.
      <Container key="3" name="c" onClick={true} />,
      // @ts-expect-error — renamed to the model's `screenReaderHidden`.
      <Container key="4" name="c" ariaHidden={true} />,
      // @ts-expect-error — Text render mode takes "H2", not the tag "h2".
      <Text key="5" name="t" renderMode="h2" />,
      // @ts-expect-error — "Paragraph", not "p".
      <Text key="6" name="t" renderMode="p" />,
    ];
    expect(rejected).toHaveLength(6);
  });

  it("captions: a template parameter is an attribute or an expression", () => {
    const rejected = [
      // @ts-expect-error — a parameter needs an `attribute` or an `expression`.
      <Text key="1" name="t">{{ template: "{1}", parameters: [{ formattingInfo: {} }] }}</Text>,
      // @ts-expect-error — a template needs its parameters list.
      <ActionButton key="2" name="b">{{ template: "{1}" }}</ActionButton>,
    ];
    expect(rejected).toHaveLength(2);
  });
});
