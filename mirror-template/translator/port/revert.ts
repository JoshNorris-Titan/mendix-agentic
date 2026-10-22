/**
 * P2 step 5 — how a port is undone, and step 6's ledger.
 *
 * Two paths, in this order:
 *   1. **MCP** — root-replace the ledger's before-value and re-verify. That is the whole of step 6's
 *      undo: the revert artifact is the FULL `pg_read_page` before-value, not a list of inverse ops.
 *      Simpler and safer than replaying inverses — and **a real loss of audit granularity**, which
 *      the port says out loud every time (`GRANULARITY`).
 *   2. **git**, when path 1 is not byte-exact (**W6**: Studio Pro keeps a parameter mapping it added,
 *      including through a root replace of the original value, so MCP cannot give the page back).
 *      Close Studio Pro, `git checkout` the page's `.mxunit`, reopen. This module only PRINTS the
 *      commands: nothing here runs git, and the port never writes to a checkout.
 *
 * **Never Ctrl+Z a port** (**W8**): MCP writes are not on Studio Pro's undo stack — a watcher saw
 * the page stay edited through Ctrl+Z and Ctrl+Y, and Josh saw nothing happen either.
 */
import { existsSync, readdirSync } from "node:fs";
import type { JsonValue } from "../ir.ts";
import type { PatchOp } from "../patch/ops.ts";
import { findPageUnit, type PageUnit } from "./mxunit.ts";

/** What a whole-page ledger entry costs in audit detail (step 6 says to report it). */
export const GRANULARITY: readonly string[] = [
  "This ledger is WHOLE-PAGE: the revert artifact is the complete pg_read_page before-value, and the undo is one root replace of it.",
  "That is simpler and safer than replaying inverse ops — nothing can half-revert — but it is a REAL LOSS OF AUDIT GRANULARITY: the ledger no longer says which property changed, only that the page did. `npm run patch`'s per-property ledger entries (one `page_edit_ledger.py record` per replace) are what that information used to be.",
  "To keep the detail, read the port's own diff (the `changes` list) beside the ledger: it names each widget and property that moved between the before-value and what was sent.",
];

export interface McpRevert {
  how: "root replace of the before-value";
  request: { moduleName: string; pageName: string; patches: PatchOp[] };
  steps: string[];
  caveat: string;
}

export interface GitRevert {
  /** Undefined when the `.mxunit` could not be identified (the reason is in `problem`). */
  unit?: PageUnit;
  problem?: string;
  checkout: string;
  /** The checkout's `.mpr`, when there is exactly one. */
  mpr?: string;
  steps: string[];
  commands: string[];
  wider: string[];
}

/** The MCP revert: one root replace of the before-value, then verify it again. */
export function mcpRevert(page: string, before: JsonValue): McpRevert {
  const [moduleName, ...rest] = page.split(".");
  return {
    how: "root replace of the before-value",
    request: { moduleName: moduleName!, pageName: rest.join("."), patches: [{ op: "replace", path: "", value: before }] },
    steps: [
      `Send this request (it is the ledger's before-value, verbatim).`,
      `Re-read the page and compare with the before-value BYTE for byte — the same classifier the write used (EDITED against the before-value).`,
      `ped_check_errors must be back to what it was before the port.`,
      `If the re-read is not byte-exact, the difference is W6's added parameter mapping: take the git path below. Do NOT accept a "close enough" revert.`,
    ],
    caveat: "W8: never use Studio Pro's Ctrl+Z to undo a port — MCP writes are not on the undo stack.",
  };
}

/** The exact (git) revert, as commands to run by hand. Nothing here runs git. */
export function gitRevert(checkout: string, page: string, content?: JsonValue): GitRevert {
  let unit: PageUnit | undefined;
  let problem: string | undefined;
  try {
    unit = findPageUnit(checkout, page, content);
  } catch (e) {
    problem = (e as Error).message;
  }
  const mprs = existsSync(checkout) ? readdirSync(checkout).filter((f) => f.endsWith(".mpr")) : [];
  const mpr = mprs.length === 1 ? mprs[0] : undefined;
  const q = (s: string) => `"${s}"`;
  const commands = unit
    ? [
        `git -C ${q(checkout)} status --short`,
        `git -C ${q(checkout)} diff --stat -- ${unit.gitPath}`,
        `git -C ${q(checkout)} checkout -- ${unit.gitPath}`,
      ]
    : [];
  return {
    ...(unit ? { unit } : {}),
    ...(problem ? { problem } : {}),
    checkout,
    ...(mpr ? { mpr } : {}),
    steps: [
      "1. CLOSE Studio Pro on this checkout. It holds the model in memory and AUTOSAVES (G4), so a restore made while it is open is written over.",
      "2. Run `git status` first and read it (G5): an ephemeral checkout is not necessarily clean, and the surgical command below must not be widened into something that discards someone else's work.",
      unit
        ? `3. Restore the page's document: ${unit.gitPath} — the .mxunit of ${page} (${unit.how}).`
        : `3. The page's .mxunit could not be identified automatically (${problem ?? "unknown"}). Find it by hand before running anything: mprcontents/<id[0:2]>/<id[2:4]>/<id>.mxunit, where <id> is the page document's id.`,
      "4. Reopen Studio Pro on this checkout and re-read the page to confirm it is back.",
      "5. G4 again: after the session, `git status` will usually show a modified .mpr and some .mxunit files even when every page was restored byte-for-byte — BSON re-serialization is not byte-stable. That is expected; clean it up with the wider form below, once you are sure nothing else in the checkout is wanted.",
    ],
    commands,
    wider: [
      `# ONLY on a checkout you have confirmed is disposable (git status first — G5):`,
      `git -C ${q(checkout)} checkout -- ${mpr ? q(mpr) : '"<the .mpr>"'} mprcontents/`,
      `# This discards EVERY model change in the checkout, not just this page's.`,
    ],
  };
}
