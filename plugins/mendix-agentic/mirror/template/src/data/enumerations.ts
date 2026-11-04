/**
 * The app's enumerations as the mirror reads them: the model's (fixtures/data/enumerations.json,
 * written by `npm run generate`) with the PROPOSED ones laid over them
 * (fixtures/data/enumerations.proposed.json, written by hand: pick lists, or new values of existing
 * ones, that a design adds before the model has them). A proposed entry replaces the model's of the
 * same name whole, so it lists every value. Read by the page engine (./runtime.ts), the sample-data
 * checks (./store.ts) and the flow runtime (src/flows/runtime.ts), so all three agree.
 *
 * THE PROPOSED FILE IS OPTIONAL. The template ships it empty and an upgrade never overwrites it, but
 * a mirror without it still loads: it is read through Vite's `import.meta.glob`, which finds no file
 * as an empty match. Browser / Vitest only, like every JSON import here; in plain Node (no Vite) the
 * proposed file is not read and only the model's enumerations are.
 */
import enumerationsJson from "../../fixtures/data/enumerations.json";

export interface EnumValue {
  value: string;
  caption: string;
}

export type EnumTable = { enumerations: Record<string, EnumValue[]> };

/** The proposed file's contents, or undefined when there is none (or outside Vite). */
function proposedFile(): EnumTable | undefined {
  try {
    const found = import.meta.glob<EnumTable>("../../fixtures/data/enumerations.proposed.json", { eager: true, import: "default" });
    return Object.values(found)[0];
  } catch {
    return undefined; // plain Node: no import.meta.glob
  }
}

/** The proposed enumerations alone (empty when there are none). */
export const PROPOSED_ENUMERATIONS: Readonly<Record<string, EnumValue[]>> = { ...(proposedFile()?.enumerations ?? {}) };

/** Enumeration (qualified name) → its values in order: the model's, then the proposed ones over them. */
export const ENUMERATIONS: Readonly<Record<string, EnumValue[]>> = { ...(enumerationsJson as EnumTable).enumerations, ...PROPOSED_ENUMERATIONS };

/** Where the mirror looks for an enumeration — for a "not found" message. */
export const ENUMERATION_SOURCES = "fixtures/data/enumerations.json or fixtures/data/enumerations.proposed.json";
