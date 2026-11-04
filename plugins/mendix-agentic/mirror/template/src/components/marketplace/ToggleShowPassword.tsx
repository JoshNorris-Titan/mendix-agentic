/**
 * ToggleShowPassword — the *Toggle show password* pluggable widget
 * (incentro.toggleshowpassword.ToggleShowPassword). Golden:
 * deployment/web/widgets/incentro/toggleshowpassword/ToggleShowPassword.mjs.
 *
 * IT RENDERS NOTHING WHERE IT SITS. The widget's own component returns `null`. What it does instead
 * is wait for an `input[type="password"]` to appear anywhere in the document and append a button to
 * **that input's parent** — so the eye appears next to the password box, not where the widget is
 * placed on the page. `Core.Login` places it in `cntLoginFieldPwd`, beside `textBox2`, which is why
 * the two end up in the same container.
 *
 * The markup it appends, verbatim from the widget's `insertAdjacentHTML`:
 *
 *   <button id="toggle-password-button-{n}" type="button" class="toggle-password-button show-val"
 *           tabindex="-1" data-visible="false">
 *     <img src="{eyeOpen|widgets/incentro/toggleshowpassword/assets/62565f46057f3455.svg}" class="icon-hide" />
 *     <img src="{eyeClosed|widgets/incentro/toggleshowpassword/assets/3e6f9b8a971bae23.svg}" class="icon-show" />
 *   </button>
 *
 * THE ID IS RANDOM IN THE CLIENT (`Math.floor(Math.random() * 1000000)`), so it cannot be
 * reproduced and no stylesheet targets it. The mirror's is `toggle-password-button-mirror-{n}`,
 * counted per document — the same treatment `data-scrollcontainer-id` gets (DIVERGENCES C11), and
 * the S3 goldens canonicalize it the same way.
 *
 * WHAT IS REPRODUCED: the markup, in the right parent, with the right classes and the right icons,
 * and the toggle itself — a click swaps the input between `password` and `text`, swaps `show-val`
 * for `hide-val`, and writes `data-visible`, exactly as `handlePasswordToggle` does.
 *
 * WHAT IS NOT: the client's MutationObservers — it re-shows the text on focus and on mouseup, and
 * re-applies `text` if something else sets the type back while the eye is open. Those guard against
 * the Mendix client resetting an input the mirror has no equivalent of. The widget also never
 * removes its button; neither does this.
 */
import { useEffect, type ReactNode } from "react";
import { staticImageUri } from "../../data/images.ts";
import { useUniversal, type UniversalProps } from "../universal.ts";

/** The widget's own bundled icons, as the compiled page serves them. */
export const DEFAULT_EYE_OPEN = "widgets/incentro/toggleshowpassword/assets/62565f46057f3455.svg";
export const DEFAULT_EYE_CLOSED = "widgets/incentro/toggleshowpassword/assets/3e6f9b8a971bae23.svg";

/** Per document, so the id is stable for a given page and a golden can canonicalize it. */
let counter = 0;

/**
 * Resets the id counter. The page document calls this on every render (src/app/PageDocument.tsx):
 * the mirror shows many pages in ONE document, so without it the id would depend on how many pages
 * had been visited before this one rather than on the page itself.
 */
export function resetTogglePasswordIds(): void {
  counter = 0;
}

export interface ToggleShowPasswordProps extends UniversalProps {
  /**
   * *Eye open* — the model's static image reference (`Titan_Theme.Image_collection.password_eye_open`),
   * resolved to its compiled `img/…` URI by the image table. The widget's own bundled asset when the
   * model sets none, which is what its `eyeOpen ? eyeOpen.value.uri : defaultEyeOpenIcon` does.
   */
  eyeOpen?: string;
  /** *Eye closed* — the same. */
  eyeClosed?: string;
  /** *Tab index* — carried for round-trip; the widget renders nothing to put it on. */
  tabIndex?: number;
  /** *Editable* — carried for round-trip; the widget has no editable surface of its own. */
  editable?: string;
}

export function ToggleShowPassword(props: ToggleShowPasswordProps): ReactNode {
  // A hidden one adds no button: the client's effect is its whole output, so *Visible* has to gate
  // the effect rather than a return — and a hook cannot be conditional, so the flag goes inside.
  const visible = useUniversal(props, "incentro.toggleshowpassword.ToggleShowPassword").visible;
  // A reference the image table does not know is NOT silently swapped for the bundled icon: that
  // would show a plausible wrong eye. It stays the reference, so the missing asset is a failed
  // request `shot` refuses to capture (src/app/shot-core.ts).
  const eyeOpen = props.eyeOpen === undefined ? DEFAULT_EYE_OPEN : (staticImageUri(props.eyeOpen) ?? props.eyeOpen);
  const eyeClosed = props.eyeClosed === undefined ? DEFAULT_EYE_CLOSED : (staticImageUri(props.eyeClosed) ?? props.eyeClosed);

  useEffect(() => {
    if (!visible) return;
    // The client reaches for `document` too (`document.querySelectorAll`), and so must this: the
    // widget renders NOTHING, so there is no node of its own to find a document from.
    const doc = globalThis.document as Document | undefined;
    if (!doc) return;
    const buttons: HTMLButtonElement[] = [];
    for (const input of doc.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
      const parent = input.parentElement;
      if (!parent) continue;
      // The widget skips a parent that already has one — several ToggleShowPasswords on a page do
      // not stack up buttons on the same input.
      if ([...parent.children].some((c) => c.id.startsWith("toggle-password-button"))) continue;

      // INSERTED AS THE WIDGET INSERTS IT — the same `insertAdjacentHTML` with the same template,
      // indentation included. Built element by element instead, the button would carry none of the
      // whitespace text nodes the widget's own markup parses into, and the two DOMs would differ by
      // three text nodes that a stylesheet CAN see (`:empty`, `+`, inline layout).
      const id = `toggle-password-button-mirror-${++counter}`;
      parent.insertAdjacentHTML(
        "beforeend",
        `<button id="${id}" type="button" class="toggle-password-button show-val" tabindex="-1">
                    <img src=${eyeOpen} class="icon-hide" />
                    <img src=${eyeClosed} class="icon-show" />
                </button>`,
      );
      const button = doc.getElementById(id) as HTMLButtonElement | null;
      if (!button) continue;
      // The widget sets this AFTER inserting, not in the template.
      button.dataset.visible = "false";
      button.addEventListener("click", () => {
        const hidden = input.type === "password";
        input.type = hidden ? "text" : "password";
        button.dataset.visible = String(hidden);
        button.classList.toggle("show-val", !hidden);
        button.classList.toggle("hide-val", hidden);
        if (hidden) input.focus();
      });
      buttons.push(button);
    }
    return () => {
      // The client never removes its buttons, but the mirror re-renders a page in place (navigation)
      // and a left-behind button would be adopted by the next page's input as "already present".
      for (const b of buttons) b.remove();
    };
  }, [visible, eyeOpen, eyeClosed]);

  // `return null`, exactly as the widget does — nothing of it is in the page.
  return null;
}
