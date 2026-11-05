/**
 * The cases of widgets.test.tsx, which loads this file only when the app has a build (see there).
 *
 * P3 — the two pluggable widgets M5 §3i's coverage table left unmodelled, each golden against its
 * real `.mjs` in deployment/web/widgets:
 *   - ProgressBar (com.mendix.widget.custom.progressbar.ProgressBar) — a static and an expression bar;
 *   - FileUploader (com.mendix.widget.web.fileuploader.FileUploader) — an empty upload list, two ways.
 *
 * A case whose widget this app's build does not ship is SKIPPED with that reason by the golden
 * harness (skipIfOracleMissing, reported NOT RUN) and starts running by itself the day the app uses it.
 *
 * Oracle props are what the compiled pages pass, converted the way the client's property wrappers
 * convert them (test/golden/stubs.ts). Mirror props are the model's. Each case carries S0's four
 * negative controls (./env.tsx → goldenS3, which also canonicalizes `data-scrollcontainer-id`).
 *
 * The FileUploader's file entries are NOT compared: they are the widget's own upload store, which
 * the mirror has no source for (DIVERGENCES C17). Every case here is the empty list, which is what
 * the page shows before anything is uploaded — and the oracle renders the same empty list when its
 * data source is empty.
 */
import * as ProgressBarModule from "@checkout/deployment/web/widgets/com/mendix/widget/custom/progressbar/ProgressBar.mjs";
import * as FileUploaderModule from "@checkout/deployment/web/widgets/com/mendix/widget/web/fileuploader/FileUploader.mjs";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { FileUploader as MirrorFileUploader, ProgressBar as MirrorProgressBar, progressPercentage } from "../../../src/components/marketplace/index.ts";
import * as S from "../../golden/stubs.ts";
import { goldenS3, mirror, stubEvaluator } from "./env.tsx";

const MxProgressBar = (ProgressBarModule as unknown as { ProgressBar: ComponentType<Record<string, unknown>> }).ProgressBar;
const MxFileUploader = (FileUploaderModule as unknown as { FileUploader: ComponentType<Record<string, unknown>> }).FileUploader;

// ------------------------------------------------------------------------------- ProgressBar

// A static progress bar: 50 of 0–100, no label.
goldenS3({
  name: "P3 ProgressBar — static value (a static bar)",
  oracle: () => <MxProgressBar type="static" staticCurrentValue={50} staticMinValue={0} staticMaxValue={100} showLabel={false} labelType="text" class="mx-name-progressBar1" />,
  mirror: () =>
    mirror(<MirrorProgressBar name="progressBar1" type="static" staticCurrentValue={50} staticMinValue={0} staticMaxValue={100} showLabel={false} labelType="text" />),
});

// An expression progress bar: 0.4 of 0–1 — max < 1, so `widget-progress-bar-alert`.
goldenS3({
  name: "P3 ProgressBar — expression values, max < 1 (an expression bar)",
  oracle: () => (
    <MxProgressBar
      type="expression"
      expressionCurrentValue={S.dynamic(0.4)}
      expressionMinValue={S.dynamic(0)}
      expressionMaxValue={S.dynamic(1)}
      showLabel={false}
      labelType="text"
      class="mx-name-progressBar1"
    />
  ),
  mirror: () =>
    mirror(
      <MirrorProgressBar
        name="progressBar1"
        type="expression"
        expressionCurrentValue="$currentObject/Completion"
        expressionMinValue="0"
        expressionMaxValue="1"
        showLabel={false}
        labelType="text"
      />,
      { evaluator: stubEvaluator({ "$currentObject/Completion": "0.4", "0": "0", "1": "1" }) },
    ),
});

goldenS3({
  name: "P3 ProgressBar — percentage label (inferred)",
  oracle: () => <MxProgressBar type="static" staticCurrentValue={30} staticMinValue={0} staticMaxValue={120} showLabel labelType="percentage" class="mx-name-progressBar2" />,
  mirror: () => mirror(<MirrorProgressBar name="progressBar2" type="static" staticCurrentValue={30} staticMinValue={0} staticMaxValue={120} showLabel labelType="percentage" />),
});

goldenS3({
  name: "P3 ProgressBar — value above the maximum shows the widget's error alert (inferred)",
  oracle: () => <MxProgressBar type="static" staticCurrentValue={150} staticMinValue={0} staticMaxValue={100} showLabel={false} labelType="text" class="mx-name-progressBar3" />,
  mirror: () => mirror(<MirrorProgressBar name="progressBar3" type="static" staticCurrentValue={150} staticMinValue={0} staticMaxValue={100} showLabel={false} labelType="text" />),
});

goldenS3({
  name: "P3 ProgressBar — hidden",
  expectEmpty: true,
  oracle: () => <></>,
  mirror: () => mirror(<MirrorProgressBar name="progressBar1" type="static" staticCurrentValue={50} visible={false} />),
});

// ------------------------------------------------------------------------------ FileUploader

const MESSAGES = {
  dropzoneIdleMessage: "PDF · DOCX · XLSX · PNG · JPG · JPEG",
} as const;

// A file uploader in files mode, no stored files, not read-only.
goldenS3({
  name: "P3 FileUploader — empty dropzone (files mode)",
  oracle: () => (
    <MxFileUploader
      class="mx-name-fileUploader1"
      uploadMode="files"
      associatedFiles={S.listValue([])}
      readOnlyMode={false}
      allowedFileFormats={[]}
      maxFilesPerUpload={10}
      maxFileSize={25}
      objectCreationTimeout={10}
      dropzoneIdleMessage={S.dynamic(MESSAGES.dropzoneIdleMessage)}
    />
  ),
  mirror: () => mirror(<MirrorFileUploader name="fileUploader1" uploadMode="files" readOnlyMode={false} allowedFileFormats={[]} maxFilesPerUpload={10} maxFileSize={25} objectCreationTimeout={10} dropzoneIdleMessage={MESSAGES.dropzoneIdleMessage} />),
});

goldenS3({
  name: "P3 FileUploader — read-only mode has no dropzone (inferred)",
  oracle: () => <MxFileUploader class="mx-name-fileUploader2" uploadMode="files" associatedFiles={S.listValue([])} readOnlyMode allowedFileFormats={[]} dropzoneIdleMessage={S.dynamic(MESSAGES.dropzoneIdleMessage)} />,
  mirror: () => mirror(<MirrorFileUploader name="fileUploader2" uploadMode="files" readOnlyMode allowedFileFormats={[]} dropzoneIdleMessage={MESSAGES.dropzoneIdleMessage} />),
});

goldenS3({
  name: "P3 FileUploader — hidden",
  expectEmpty: true,
  oracle: () => <></>,
  mirror: () => mirror(<MirrorFileUploader name="fileUploader1" visible={false} />),
});

describe("P3 widget arithmetic", () => {
  it("the progress percentage is the widget's own: clamped, rounded, absolute", () => {
    expect(progressPercentage(50, 0, 100)).toBe(50);
    expect(progressPercentage(0.4, 0, 1)).toBe(40);
    expect(progressPercentage(-5, 0, 100)).toBe(0);
    expect(progressPercentage(150, 0, 100)).toBe(100);
    expect(progressPercentage(30, 0, 120)).toBe(25);
  });
});
