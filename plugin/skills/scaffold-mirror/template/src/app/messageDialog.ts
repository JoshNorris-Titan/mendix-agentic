/**
 * A flow's *Show message*, on screen (2026-09-28, CC contacts).
 *
 * Until now the mirror only RECORDED a `showMessage` effect (src/flows/effects.ts) and drew
 * nothing, so every "Information" / "Warning" / "Error" the app's flows raise was invisible — and a
 * Gate 2 proposal that answers with a message (the CC contacts email MOCK does) could not be seen.
 *
 * This draws the Mendix client's message dialog as plain DOM beside #root: the same
 * `.modal-dialog.mx-dialog` shape the theme styles (header with the type, body with the text, one
 * OK button), over an underlay, and removes it on OK. It is NOT the client's dialog widget (no focus
 * trap, no blocking of the flow — the mirror's flows are synchronous and have finished by the time
 * it shows; see DIVERGENCES C2 on popup behaviour). Several messages stack, newest on top.
 */
const CAPTIONS: Readonly<Record<string, string>> = { information: "Information", warning: "Warning", error: "Error" };

export function showMessageDialog(type: string, text: string): void {
  const kind = type.toLowerCase();
  const underlay = document.createElement("div");
  underlay.className = "mx-underlay";
  underlay.style.cssText = "position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.35)";
  const dialog = document.createElement("div");
  dialog.className = `modal-dialog mx-dialog mx-dialog-${kind}`;
  dialog.setAttribute("role", kind === "error" ? "alertdialog" : "dialog");
  dialog.dataset.mirrorMessage = kind;
  dialog.style.cssText = "position:fixed;left:50%;top:20%;transform:translateX(-50%);z-index:1001;max-width:560px;width:calc(100% - 32px)";
  const content = document.createElement("div");
  content.className = "modal-content mx-dialog-content";
  const header = document.createElement("div");
  header.className = "modal-header mx-dialog-header";
  const title = document.createElement("h4");
  title.className = "mx-dialog-caption";
  title.textContent = CAPTIONS[kind] ?? type;
  header.append(title);
  const body = document.createElement("div");
  body.className = "modal-body mx-dialog-body";
  const p = document.createElement("p");
  p.style.whiteSpace = "pre-line";
  p.textContent = text;
  body.append(p);
  const footer = document.createElement("div");
  footer.className = "modal-footer mx-dialog-footer";
  const ok = document.createElement("button");
  ok.type = "button";
  ok.className = "btn btn-primary mx-name-mirrorMessageOk";
  ok.textContent = "OK";
  ok.addEventListener("click", () => {
    underlay.remove();
    dialog.remove();
  });
  footer.append(ok);
  content.append(header, body, footer);
  dialog.append(content);
  document.body.append(underlay, dialog);
  ok.focus();
}
