/**
 * `@Module.Constant` — the app's 35 constants and their values.
 *
 * The values are the build's `deployment/model/metadata.json` → `Constants`, which carries every
 * constant's `Name`, `Type` and `DefaultValue`. That is the MODEL's default, not a deployed
 * environment's override: Mendix Cloud can override a constant per environment, and nothing in the
 * build says what a given environment set it to. The mirror shows the default and says so here.
 * `RuntimeOptions.constants` overrides one by name, for a test that needs another value.
 *
 * Both runtimes read it — the page evaluator (`src/data/runtime.ts` → `EvalHost.constant`) and a
 * generated flow (`src/flows/runtime.ts` → `f.constant`) — which is why it is its own module: the
 * flow runtime must not import the page runtime (the generated tree is imported from the registry
 * the page runtime itself imports). An unknown constant throws, and the caller marks it; nothing is
 * ever guessed.
 *
 * Build-stale like everything under `deployment/`: it is the last F5, not the last save.
 */
import Big from "big.js";
import metadataJson from "@checkout/deployment/model/metadata.json";
import { UnresolvedError, type Value } from "../expr/evaluate.ts";
import { parseDate } from "./store.ts";

export interface MetadataConstant {
  Name: string;
  Type: string;
  DefaultValue: string;
}

/** Every constant in the build, with its default value. */
export const METADATA_CONSTANTS: readonly MetadataConstant[] = (metadataJson as { Constants?: MetadataConstant[] }).Constants ?? [];

/** `@Module.Constant`, typed by the constant's own type. Throws UnresolvedError for an unknown name. */
export function constantValue(name: string, overrides: Readonly<Record<string, string>> | undefined): Value {
  const c = METADATA_CONSTANTS.find((x) => x.Name === name);
  if (!c) throw new UnresolvedError(`unknown constant @${name}`);
  const raw = overrides?.[name] ?? c.DefaultValue;
  switch (c.Type) {
    case "Boolean":
      return raw.toLowerCase() === "true";
    case "Integer":
    case "Long":
    case "Decimal":
      return raw === "" ? undefined : new Big(raw);
    case "DateTime":
      return raw === "" ? undefined : parseDate(raw);
    default:
      return raw;
  }
}
