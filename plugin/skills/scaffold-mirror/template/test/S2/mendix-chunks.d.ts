/**
 * Two internal chunks of the Mendix client that the S2 oracles need initialised, the way
 * the client's startApp() initialises them. Their file names change with every Mendix release, so
 * vitest.config.ts finds them by what they export (starter; 11.12.2: BVREe3yJ / CUBAEwgG).
 *
 * - system-texts exports `s` = setSystemTexts(texts) — ListView's "No items found" / "Load more...".
 * - localization exports `s` = startupLocalization(config, roundingMode, decimalScale) — the
 *   DatePicker's constructor reads the locale (languageTag → calendar system).
 * - Also `@checkout/…/index.js?raw`, declared in src/components/checkout-modules.d.ts.
 */
declare module "mendix-internal/system-texts" {
  export const s: (systemTexts: Record<string, readonly string[]>) => void;
}
declare module "mendix-internal/localization" {
  export const s: (config: Record<string, unknown>, roundingMode: string, decimalScale?: number) => void;
}
declare module "*.html?raw" {
  const source: string;
  export default source;
}
