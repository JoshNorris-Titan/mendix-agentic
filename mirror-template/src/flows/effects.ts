/**
 * CLIENT EFFECTS — what a flow or an action asks the Mendix CLIENT to do, as RECORDED CALLS (M5
 * plan D7: `ctx` carries them). The mirror runs no client: it records each call in the world's
 * EffectLog (src/data/world.ts), where a test, the page document (`window.__mirrorWorld.effects`)
 * or the shell can read it. Nothing here navigates: the log is the record, and src/app/PageDocument.tsx
 * drives the installed navigator from it. What this applies directly:
 *
 *   showPage(page, args)          recorded — and, where a navigator is installed
 *                                 (src/data/navigation.ts), it opens that page with those objects
 *   closePage()                   recorded — and goes back, where a navigator is installed
 *   showMessage(type, text)       recorded
 *   validationFeedback(o, a, m)   recorded AND applied: the object's working copy gets the message
 *                                 (ObjectSession.setValidation), so the input shows its invalid state
 *   downloadFile(file, inBrowser) recorded — and src/app/PageDocument.tsx hands the browser the bytes
 *                                 a flow wrote for that FileDocument (src/data/files.ts), if any
 */
import type { MirrorObject } from "../data/store.ts";

export type MessageType = "information" | "warning" | "error";

export type ClientEffect =
  | { readonly kind: "showPage"; readonly page: string; readonly args?: Readonly<Record<string, string | null>>; readonly by?: string }
  | { readonly kind: "closePage"; readonly by?: string }
  | { readonly kind: "showMessage"; readonly type: MessageType; readonly text: string; readonly by?: string }
  | { readonly kind: "validationFeedback"; readonly object: string; readonly member: string; readonly message: string; readonly by?: string }
  | { readonly kind: "downloadFile"; readonly object: string; readonly showInBrowser: boolean; readonly by?: string };

/** The calls a flow makes on the client (FlowContext.effects). */
export interface ClientEffects {
  showPage(page: string, args?: Readonly<Record<string, MirrorObject | null | undefined>>): void;
  closePage(): void;
  showMessage(type: MessageType, text: string): void;
  validationFeedback(object: MirrorObject | string, member: string, message: string): void;
  /** The *Download file* activity: the client fetches a FileDocument's contents. */
  downloadFile(object: MirrorObject | string, showInBrowser: boolean): void;
}

/** The recorded effects, oldest first (one log per world). */
export class EffectLog {
  private list: readonly ClientEffect[] = [];
  private readonly listeners = new Set<() => void>();

  record(effect: ClientEffect): void {
    this.list = [...this.list, effect];
    for (const l of [...this.listeners]) l();
  }

  /** Every effect so far (a stable array between changes). */
  entries = (): readonly ClientEffect[] => this.list;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  clear(): void {
    if (this.list.length === 0) return;
    this.list = [];
    for (const l of [...this.listeners]) l();
  }
}

/**
 * The ClientEffects a flow gets: every call recorded in `log` (with `by`, the flow or action that
 * made it); validation feedback also applied through `setValidation`.
 */
export function recordingEffects(log: EffectLog, setValidation: (id: string, member: string, message: string) => void, by?: string): ClientEffects {
  const tag = by !== undefined ? { by } : {};
  return {
    showPage(page, args) {
      const ids = args ? Object.fromEntries(Object.entries(args).map(([k, v]) => [k, v ? v.$id : null])) : undefined;
      log.record({ kind: "showPage", page, ...(ids ? { args: ids } : {}), ...tag });
    },
    closePage() {
      log.record({ kind: "closePage", ...tag });
    },
    showMessage(type, text) {
      log.record({ kind: "showMessage", type, text, ...tag });
    },
    validationFeedback(object, member, message) {
      const id = typeof object === "string" ? object : object.$id;
      setValidation(id, member, message);
      log.record({ kind: "validationFeedback", object: id, member, message, ...tag });
    },
    downloadFile(object, showInBrowser) {
      const id = typeof object === "string" ? object : object.$id;
      log.record({ kind: "downloadFile", object: id, showInBrowser, ...tag });
    },
  };
}
