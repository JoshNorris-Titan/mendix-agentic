/**
 * FileUploader — the *File uploader* pluggable widget (com.mendix.widget.web.fileuploader.FileUploader).
 * Contract §3 "Small marketplace widgets"; golden:
 * deployment/web/widgets/com/mendix/widget/web/fileuploader/FileUploader.mjs.
 *
 *   <div class="{class} widget-file-uploader" style={style}>
 *     — unless *Read-only mode* —
 *     <div class="dropzone" role="presentation" tabindex="0">
 *       <div class="file-icon"></div>
 *       <p class="upload-text">{dropzone idle message}</p>
 *       <input accept="…" multiple type="file" tabindex="-1" style="{see below}">
 *     </div>
 *     <div class="files-list"></div>
 *   </div>
 *
 * Note the class order: the widget writes `classNames(props.class, "widget-file-uploader")`, so the
 * model's classes (with `mx-name-…`) come FIRST — the opposite of most widgets.
 *
 * The dropzone's attributes are react-dropzone's `getRootProps` / `getInputProps` (the handlers are
 * behaviour and are not attached here): `role="presentation"` and `tabindex="0"` on the zone, and
 * on the input `type="file"`, `multiple`, `tabindex="-1"`, a hiding `style` and `accept`
 * from *Allowed file formats* — `accept` is ALWAYS written, empty when no format is set (golden).
 * The three dropzone messages are one property each and only the IDLE one is on screen; the
 * accepted / rejected ones appear while a file is being dragged, which is behaviour.
 *
 * THE INPUT'S STYLE DEPENDS ON THE WIDGET'S VERSION (the react-dropzone it bundles): FileUploader
 * 2.0.0 writes `display: none`, 2.5.0 a visually-hidden 1px clipped box (both read from a compiled
 * FileUploader.mjs; the versions in between were not seen, so the switch sits at 2.5.0 until one is).
 * The version is the checkout's widget package's, from `MIRROR_SETTINGS.widgetVersions`; when the
 * engine does not know it, the older form is written.
 *
 * The 2.x settings with no markup of their own (the queued / limit / retry messages, *On upload
 * failure*, the custom buttons) are carried, since everything they label is a file entry.
 *
 * NOT REPRODUCED (DIVERGENCES C17): the file entries (`div.file-entry` and everything in them) and
 * the `div.dropzone-message` error line. Both come from the widget's own upload store — a file's
 * name, size, upload progress and status — which exists only while the widget runs; the model
 * carries no file list, and the mirror has no upload. The list renders empty, which is what the
 * page shows before anything is uploaded.
 */
import type { CSSProperties, ReactNode } from "react";
import type { ModelJson } from "../../context.ts";
import { useCaptionResolver, type Caption } from "../caption.ts";
import { MIRROR_SETTINGS, versionAtLeast } from "../../model/mendix-version.ts";
import { joinClasses, useUniversal, type UniversalProps } from "../universal.ts";

const WIDGET_ID = "com.mendix.widget.web.fileuploader.FileUploader";

export type UploadMode = "files" | "images";

export interface FileUploaderProps extends UniversalProps {
  /** *Upload mode*. */
  uploadMode?: UploadMode;
  /** *Associated files* — the data source of the files already stored. Carried; the list renders empty. */
  associatedFiles?: ModelJson;
  /** *Read-only mode*: no dropzone. */
  readOnlyMode?: boolean;
  /** *Create file action* — the model's action JSON. Carried. */
  createFileAction?: ModelJson;
  /** *Allowed file formats* — each entry's `filterName` / `filterExtensions`. */
  allowedFileFormats?: ReadonlyArray<ModelJson>;
  /** A number in older versions; an expression string ("10") in 2.x. Carried. */
  maxFilesPerUpload?: number | string;
  maxFileSize?: number;
  objectCreationTimeout?: number;
  /** The message on the dropzone. */
  dropzoneIdleMessage?: Caption;
  /** Carried, shown only while dragging (behaviour). */
  dropzoneAcceptedMessage?: Caption;
  dropzoneRejectedMessage?: Caption;
  /** Carried; every one of these belongs to an upload in progress or finished. */
  uploadInProgressMessage?: Caption;
  /** *Upload queued message* (2.x): on a queued file entry, which is not reproduced (C17). Carried. */
  uploadQueuedMessage?: Caption;
  uploadSuccessMessage?: Caption;
  uploadFailureGenericMessage?: Caption;
  uploadFailureInvalidFileFormatMessage?: Caption;
  uploadFailureFileIsTooBigMessage?: Caption;
  uploadFailureTooManyFilesMessage?: Caption;
  /** 2.x: shown when the upload limit is reached. Carried; file entries are not reproduced (C17). */
  uploadLimitReachedMessage?: Caption;
  /** 2.x: the retry button text on a failed file entry. Carried (C17). */
  retryButtonTextMessage?: Caption;
  /** 2.x: *On upload failure* — the model's action JSON. Carried. */
  onUploadFailureFile?: ModelJson;
  /** 2.x: *Enable custom buttons* and the buttons. Carried (file entries are not reproduced). */
  enableCustomButtons?: boolean;
  customButtons?: ReadonlyArray<ModelJson>;
  unavailableCreateActionMessage?: Caption;
  downloadButtonTextMessage?: Caption;
  removeButtonTextMessage?: Caption;
  removeSuccessMessage?: Caption;
  removeErrorMessage?: Caption;
  tabIndex?: number;
  /** *Editability* (model). The widget renders nothing from it; carried for round-trip. */
  editable?: string;
  /** *Editable condition* (model `conditionalEditabilitySettings.expression`). Carried. */
  editabilityCondition?: string;
}

/** react-dropzone's `accept` for the widget's *Allowed file formats* ("" when none are set). */
export function acceptedFileTypes(formats: ReadonlyArray<ModelJson> | undefined): string {
  const list = (formats ?? [])
    .map((f) => String((f as Record<string, unknown>).filterExtensions ?? ""))
    .filter((s) => s !== "");
  return list.join(",");
}

/** The file input's inline style from FileUploader 2.5.0 (react-dropzone's visually-hidden input). */
const HIDDEN_INPUT = {
  border: 0,
  clip: "rect(0px, 0px, 0px, 0px)",
  clipPath: "inset(50%)",
  height: "1px",
  margin: "0px -1px -1px 0px",
  overflow: "hidden",
  padding: 0,
  position: "absolute",
  width: "1px",
  whiteSpace: "nowrap",
} as const;

/** The file input's style for a FileUploader version (see the header); unknown → the older form. */
export function fileInputStyle(widgetVersion: string | undefined): CSSProperties {
  return widgetVersion !== undefined && versionAtLeast(widgetVersion, "2.5.0") ? HIDDEN_INPUT : { display: "none" };
}

/** The checkout's FileUploader version, when the engine was told it. */
function installedVersion(): string | undefined {
  return (MIRROR_SETTINGS as { widgetVersions?: Readonly<Record<string, string>> }).widgetVersions?.[WIDGET_ID];
}

export function FileUploader(props: FileUploaderProps): ReactNode {
  const u = useUniversal(props, WIDGET_ID);
  const caption = useCaptionResolver();
  if (!u.visible) return null;
  const accept = acceptedFileTypes(props.allowedFileFormats);
  return (
    <div className={joinClasses(u.className, "widget-file-uploader")} style={u.style}>
      {props.readOnlyMode === true ? null : (
        <div className="dropzone" role="presentation" tabIndex={0}>
          <div className="file-icon" />
          <p className="upload-text">{caption(props.dropzoneIdleMessage, u.widget, u.scope)}</p>
          <input accept={accept} multiple type="file" tabIndex={-1} style={fileInputStyle(installedVersion())} />
        </div>
      )}
      <div className="files-list" />
    </div>
  );
}
