/**
 * The synthetic `Sample` module (./sample.ts) with one more attribute: a Boolean `Archived` on
 * `Sample.Customer`, for writable.cases.tsx's check box and radio buttons. For `vi.mock` of
 * fixtures/domain/index.ts; imports nothing from the engine, so the mock can load it.
 */
import { withSampleDomain } from "./sample.ts";

export function withWritableDomain(real: { DOMAIN_MODULES: readonly unknown[] }) {
  const base = withSampleDomain(real);
  const modules = base.DOMAIN_MODULES.map((m) => {
    const mod = m as { $ModuleName?: string; entities?: Array<{ $QualifiedName: string; attributes: unknown[] }> };
    if (mod.$ModuleName !== "Sample") return m;
    return {
      ...mod,
      entities: mod.entities!.map((e) =>
        e.$QualifiedName !== "Sample.Customer"
          ? e
          : {
              ...e,
              attributes: [
                ...e.attributes,
                {
                  $Type: "DomainModels$Attribute",
                  $QualifiedName: "Sample.Customer.Archived",
                  name: "Archived",
                  type: { $Type: "DomainModels$BooleanAttributeType" },
                  value: { $Type: "DomainModels$StoredValue", defaultValue: "false" },
                },
              ],
            },
      ),
    };
  });
  return { ...base, DOMAIN_MODULES: modules };
}
