/**
 * FILE CONTENTS — the bytes a flow wrote into a `System.FileDocument`, by object id.
 *
 * The mirror's store holds a FileDocument's members (Name, Size, …) but not its contents: the app
 * keeps those in file storage, outside the database, and nothing in the mirror used to write any.
 * A flow that produces a file (today only a Java action stand-in such as the .xlsx writer, ./xlsx.ts) puts
 * its bytes here, and `downloadFile` (src/flows/effects.ts → src/app/PageDocument.tsx) hands them to
 * the browser. Module-level and in memory: a reload forgets them, as a session reset should.
 */

export interface FileContents {
  readonly name: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

const contents = new Map<string, FileContents>();

export function storeFileContents(objectId: string, file: FileContents): void {
  contents.set(objectId, file);
}

export function fileContents(objectId: string): FileContents | undefined {
  return contents.get(objectId);
}

/** Save a stored file through the browser, as the client's *Download file* does. */
export function downloadInBrowser(objectId: string): boolean {
  const file = contents.get(objectId);
  if (!file || typeof document === "undefined") return false;
  const url = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: file.mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
