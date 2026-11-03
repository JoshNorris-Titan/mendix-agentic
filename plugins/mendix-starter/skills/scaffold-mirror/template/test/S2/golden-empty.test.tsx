/**
 * Gate 3 R9 — a golden where BOTH sides render nothing proves nothing.
 *
 * Two empty DOMs compare equal, and every negative control then only adds to the mirror's DOM — so
 * `oracle: () => <></>` passed whatever the mirror did, as long as it also rendered nothing. The
 * harness now requires the oracle to render something, unless the case is flagged `expectEmpty`
 * (and then the oracle must render nothing — the real widget, hidden).
 */
import { ConditionalVisibilityWrapper as MxVisibility } from "mendix/widgets/web/ConditionalVisibilityWrapper";
import { Text as MxText } from "mendix/widgets/web/Text";
import { describe, expect, it } from "vitest";
import { Text, Visible } from "../../src/components/index.ts";
import { expectOracleContent, runGolden } from "../golden/harness.ts";
import * as S from "../golden/stubs.ts";

describe("R9 the harness's oracle-content check", () => {
  it("two empty renders compare equal — the blind spot the check closes", async () => {
    const r = await runGolden(<></>, <></>);
    expect(r.comparison.equal).toBe(true);
    expect(r.oracleEmpty).toBe(true);
    expect(() => expectOracleContent(r.oracleEmpty, undefined, r.oracleHtml)).toThrow(/the oracle rendered NOTHING/);
  });

  it("an expectEmpty case whose oracle renders something fails", async () => {
    const r = await runGolden(<MxText renderMode="span" class="mx-name-t" caption={S.text("x")} />, <Text name="t">x</Text>);
    expect(r.oracleEmpty).toBe(false);
    expect(() => expectOracleContent(r.oracleEmpty, true, r.oracleHtml)).toThrow(/flagged expectEmpty/);
    expect(() => expectOracleContent(r.oracleEmpty, undefined, r.oracleHtml)).not.toThrow();
  });

  it("an expectEmpty case with the real widget hidden passes", async () => {
    const r = await runGolden(
      <MxVisibility visible={S.dynamic(false)} contents={[<MxText key="t" class="mx-name-t" renderMode="span" caption={S.text("x")} />]} />,
      <Visible name="t" visible="false">
        <Text name="t">x</Text>
      </Visible>,
    );
    expect(r.comparison.equal).toBe(true);
    expect(() => expectOracleContent(r.oracleEmpty, true, r.oracleHtml)).not.toThrow();
  });

  it("a U+00A0-only render is not empty (an empty Text caption)", async () => {
    const r = await runGolden(<MxText renderMode="span" class="mx-name-t" caption={S.text("")} />, <Text name="t">{""}</Text>);
    expect(r.oracleEmpty).toBe(false);
  });
});
