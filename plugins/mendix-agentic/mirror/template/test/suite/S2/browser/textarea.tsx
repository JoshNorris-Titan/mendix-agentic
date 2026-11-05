/**
 * S2 browser page, served by the mirror's own `vite dev` at /test/suite/S2/browser/index.html and
 * driven by test/suite/S2/textarea.browser.test.ts (Playwright, mirror dev server only).
 *
 * The real TextArea writes an inline `height: …px !important` measured in the browser; jsdom
 * cannot measure, so the jsdom goldens never see it. Here the real FormGroup + TextArea and the
 * mirror's TextArea render side by side in Chromium and are compared with the golden comparison
 * (including the inline style) and its four negative controls. Results land on
 * `window.__suiteS2textarea`.
 */
import { FormGroup as MxFormGroup } from "mendix/widgets/web/FormGroup";
import { TextArea as MxTextArea } from "mendix/widgets/web/TextArea";
import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { TextArea } from "../../../../src/components/TextArea.tsx";
import { DataContext, PageContext, staticDataResolver } from "../../../../src/context.ts";
import { compareDom, runControls } from "../../../golden/compare.ts";
import * as S from "../../../golden/stubs.ts";

export interface TextareaResult {
  ok: boolean;
  oracleHeight: string;
  mirrorHeight: string;
  detail: string;
}

declare global {
  interface Window {
    __suiteS2textarea?: { done: boolean; results: Record<string, TextareaResult> };
  }
}

const results: Record<string, TextareaResult> = {};
window.__suiteS2textarea = { done: false, results };
const cases = document.getElementById("cases")!;

async function mount(parent: HTMLElement, el: ReactElement): Promise<HTMLElement> {
  const host = document.createElement("div");
  parent.appendChild(host);
  flushSync(() => createRoot(host).render(el));
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  return host;
}

async function textareaCase(name: string, boxClass: string, value: string, lines: number) {
  const section = document.createElement("section");
  section.className = boxClass;
  section.dataset.case = name;
  cases.appendChild(section);
  const id = `p.Sample.S2Browser.${name}`;
  const autoGrow = lines === 0;
  const oracle = await mount(
    section,
    <MxFormGroup
      {...S.formGroupProps({ orientation: "vertical" })}
      class={`mx-name-${name} mx-textarea`}
      caption={S.text("Notes")}
      labelFor={id}
      control={[
        <MxTextArea
          key="c"
          id={id}
          inputValue={S.editable(value)}
          {...(autoGrow ? {} : { numberOfLines: lines })}
          autoGrow={autoGrow}
          placeholder={S.text("")}
          readOnlyStyle="control"
          submitWhileEditing={false}
          submitDelay={300}
        />,
      ]}
    />,
  );
  const mirror = await mount(
    section,
    <PageContext.Provider value={{ qualifiedName: "Sample.S2Browser" }}>
      <DataContext.Provider value={staticDataResolver({ attributes: { "Sample.X.Notes": { value, displayValue: value } } })}>
        <TextArea name={name} attribute="Sample.X.Notes" label="Notes" numberOfLines={lines} />
      </DataContext.Provider>
    </PageContext.Provider>,
  );
  const cmp = compareDom(oracle, mirror);
  const bitten = runControls(oracle, mirror).filter((c) => c.failed).length;
  const oracleHeight = oracle.querySelector("textarea")!.style.height;
  const mirrorHeight = mirror.querySelector("textarea")!.style.height;
  results[name] = {
    ok: cmp.equal && bitten === 4 && oracleHeight !== "",
    oracleHeight,
    mirrorHeight,
    detail: `match=${cmp.equal} ${cmp.diffs.join("; ")} | controls failing: ${bitten}/4`,
  };
}

const LONG = Array.from({ length: 7 }, (_, i) => `line ${i + 1}`).join("\n");

async function run() {
  await textareaCase("taFiveShort", "border-box", "One short line", 5);
  await textareaCase("taThreeLong", "border-box", LONG, 3);
  await textareaCase("taAutoGrow", "border-box", LONG, 0);
  await textareaCase("taAutoGrowShort", "border-box", "x", 0);
  await textareaCase("taContentBox", "content-box", "Two\nlines", 5);
  window.__suiteS2textarea!.done = true;
}

void run();
