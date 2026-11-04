/**
 * FileManager — Studio Pro *File manager* (Pages$FileManager), inside its FormGroup (`mx-filemanager`).
 * Read from the client (mendix/widgets/web/FileManager.js, compiled as
 * deployment/web/dist/chunks/FileManager-*.js; the client's widget code is the same on 11.12.2 and 11.15.0 apart from its chunk names):
 *
 *   <div class="mx-compound-control" data-focusindex="0">
 *     upload (type Upload | Both):
 *       <form class="sr-only" enctype="multipart/form-data" method="POST"><input type="file" tabindex="-1" [disabled]></form>
 *       <input type="text" class="form-control" readonly value="{file name | no_file_selected}" aria-labelledby="{id}-label">
 *       <button type="button" class="btn mx-button mx-fileinput-upload-button" id="{id}-upload"
 *               aria-labelledby="{id}-label {id}-upload" [disabled]>{upload}</button>
 *     download (type Download | Both):
 *       <button type="button" class="btn mx-button mx-fileinput-download-button" id="{id}-download"
 *               aria-labelledby="{id}-label {id}-download" [disabled]>{download}<span class="sr-only">{file name}</span></button>
 *   </div>
 *
 * The control works on the data view's FileDocument (`content` = the scope object), so there is no
 * attribute. The mirror has no file contents: the file name is the object's `Name` when it has one,
 * download is disabled unless it does, and choosing a file only shows its name (nothing is stored).
 * Button and placeholder texts are system texts (./systemTexts.ts); the validation alert (`{id}-error`,
 * the client's Alert) is not reproduced.
 */
import { useState, type ReactNode } from "react";
import type { Caption } from "./caption.ts";
import { FormGroup } from "./FormGroup.tsx";
import { useInput, type InputProps } from "./input.ts";
import { systemText } from "./systemTexts.ts";

export type FileManagerType = "Upload" | "Download" | "Both";

export interface FileManagerProps extends Omit<InputProps, "attribute"> {
  /** *Type*. Default Both. */
  type?: FileManagerType;
  /** *Maximum file size (MB)*. Carried; the mirror stores no file. */
  maxFileSize?: number;
  /** *Show file in browser*. Carried; the mirror opens nothing. */
  showFileInBrowser?: boolean;
  label?: Caption;
}

export function FileManager(props: FileManagerProps): ReactNode {
  // The FileDocument's `Name` stands in for the attribute: it is what the control shows.
  const r = useInput({ ...props, attribute: "System.FileDocument.Name" }, "mx-filemanager");
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  if (!r.visible) return null;
  const id = r.id;
  const type = props.type ?? "Both";
  const upload = type === "Upload" || type === "Both";
  const download = type === "Download" || type === "Both";
  const name = chosen ?? (r.state.displayValue || undefined);
  return (
    <FormGroup
      className={r.groupClassName}
      style={r.groupStyle}
      caption={r.label}
      labelFor={r.label !== undefined ? id : undefined}
      orientation={r.orientation}
      width={r.width}
      hasError={false}
    >
      <div className="mx-compound-control" data-focusindex={props.tabIndex ?? 0}>
        {upload ? (
          <>
            <form className="sr-only" encType="multipart/form-data" method="POST" onSubmit={() => false}>
              <input type="file" disabled={r.readOnly} tabIndex={-1} data-testid="file-input" onChange={(e) => setChosen(e.target.files?.[0]?.name)} />
            </form>
            <input type="text" className="form-control" readOnly value={name ?? systemText("mxui.widget.FileInput.no_file_selected")} aria-labelledby={`${id}-label`} />
            <button type="button" disabled={r.readOnly} className="btn mx-button mx-fileinput-upload-button" id={`${id}-upload`} aria-labelledby={`${id}-label ${id}-upload`}>
              {systemText("mxui.widget.FileInput.upload")}
            </button>
          </>
        ) : null}
        {download ? (
          <button type="button" disabled={!name} className="btn mx-button mx-fileinput-download-button" id={`${id}-download`} aria-labelledby={`${id}-label ${id}-download`}>
            {systemText("mxui.widget.FileInput.download")}
            <span className="sr-only">{name ?? ""}</span>
          </button>
        ) : null}
      </div>
    </FormGroup>
  );
}
