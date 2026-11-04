/**
 * Checkout files src/data imports through the `@checkout` alias. Declared by exact name so the
 * wildcard `@checkout/*` declaration (test/golden/mendix-runtime.d.ts) does not apply.
 */
declare module "@checkout/deployment/model/metadata.json" {
  const metadata: {
    RuntimeVersion?: string;
    Languages?: string[];
    Constants?: Array<{ Name: string; Type: string; Description?: string; DefaultValue: string }>;
  };
  export default metadata;
}
