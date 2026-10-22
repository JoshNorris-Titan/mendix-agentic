/**
 * The checkout's compiled client entry, imported as text by ./systemTexts.ts. Declared by exact
 * name because S0's `@checkout/*` pattern (test/golden/mendix-runtime.d.ts, a component module)
 * would otherwise win over Vite's `*?raw`.
 */
declare module "@checkout/deployment/web/index.js?raw" {
  const source: string;
  export default source;
}
