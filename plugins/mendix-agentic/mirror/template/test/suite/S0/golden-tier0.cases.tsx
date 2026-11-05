/**
 * S0 golden spike: Container and Text against the real Container.js / Text.js.
 * The oracle gets the props the compiled page passes (class = "mx-name-X {class}", caption as a
 * DynamicValue); the mirror gets Studio Pro's property names and enumeration values.
 *
 * Updated in S2 (model names): every compiled Container is a div with ariaHidden={false} (2,143 of
 * 2,143), so the earlier h1 / span Container cases — shapes no compiled page produces — are now
 * divs; Text render modes are the model's ("H2", "Paragraph").
 */
import { Container as MxContainer } from "mendix/widgets/web/Container";
import { Text as MxText } from "mendix/widgets/web/Text";
import { describe, expect, it } from "vitest";
import { Container } from "../../../src/components/Container.tsx";
import { Text } from "../../../src/components/Text.tsx";
import { golden, NBSP, render } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";

// ----------------------------------------------------------------------------- Container

golden({
  name: "Container div with class",
  oracle: () => <MxContainer class="mx-name-cntPage sample-stack sample-page" renderMode="div" content={[]} ariaHidden={false} />,
  mirror: () => <Container name="cntPage" class="sample-stack sample-page" />,
});

golden({
  name: "Container div with style and a child Text",
  oracle: () => (
    <MxContainer
      class="mx-name-cntTitle"
      renderMode="div"
      style={{ gap: "8px" }}
      content={[<MxText key="t" class="mx-name-lblTitle" renderMode="span" caption={S.text("Reports")} />]}
      ariaHidden={false}
    />
  ),
  mirror: () => (
    <Container name="cntTitle" renderMode="Div" style={{ gap: "8px" }}>
      <Text name="lblTitle">Reports</Text>
    </Container>
  ),
});

golden({
  name: "Container clickable",
  oracle: () => <MxContainer class="mx-name-cntClick card" renderMode="div" onClick={S.action()} content={[]} ariaHidden={false} />,
  mirror: () => <Container name="cntClick" class="card" onClickAction={true} />,
});

golden({
  name: "Container with a literal dynamic class",
  oracle: () => <MxContainer class="mx-name-cntDyn base status-badge" renderMode="div" content={[]} ariaHidden={false} />,
  mirror: () => <Container name="cntDyn" class="base" dynamicClass="'status-badge'" />,
});

// ---------------------------------------------------------------------------------- Text

golden({
  name: "Text h2 non-empty",
  oracle: () => <MxText class="mx-name-label1 pageheader-title" renderMode="h2" caption={S.text("Active Sessions")} />,
  mirror: () => (
    <Text name="label1" class="pageheader-title" renderMode="H2">
      Active Sessions
    </Text>
  ),
});

golden({
  name: "Text span empty caption (U+00A0)",
  oracle: () => <MxText class="mx-name-txtEmpty" renderMode="span" caption={S.text("")} />,
  mirror: () => <Text name="txtEmpty">{""}</Text>,
});

golden({
  name: "Text p with a caption containing spaces",
  oracle: () => <MxText class="mx-name-txtPara" renderMode="p" caption={S.text("Hours this month")} />,
  mirror: () => (
    <Text name="txtPara" renderMode="Paragraph">
      Hours this month
    </Text>
  ),
});

// --------------------------------------------------------------------- component behaviour

describe("tier-0 components", () => {
  it("an empty Text renders exactly one U+00A0, like the real InlineText", async () => {
    const r = await render(<MxText class="mx-name-x" renderMode="span" caption={S.text("")} />);
    const m = await render(<Text name="x" />);
    expect(r.container.textContent).toBe(NBSP);
    expect(m.container.textContent).toBe(NBSP);
    expect(m.container.querySelector("span")!.matches(":empty")).toBe(false);
    await r.unmount();
    await m.unmount();
  });

  it("visible={false} renders nothing", async () => {
    const c = await render(<Container name="hidden" visible={false} />);
    const t = await render(<Text name="hidden" visible={false}>x</Text>);
    expect(c.container.childNodes.length).toBe(0);
    expect(t.container.childNodes.length).toBe(0);
    await c.unmount();
    await t.unmount();
  });

  it("an unevaluated expression throws instead of rendering silently", async () => {
    await expect(render(<Container name="c" dynamicClass="if $x then 'a' else 'b'" />)).rejects.toThrow(
      /no expression evaluator is installed/,
    );
    await expect(render(<Text name="t" visible="$currentObject/Show">x</Text>)).rejects.toThrow(
      /no expression evaluator is installed/,
    );
  });
});
