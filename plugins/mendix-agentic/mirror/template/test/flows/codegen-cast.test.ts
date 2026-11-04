/**
 * The flow generator prints a Cast object inside an inheritance split's branch as a new name for
 * the split's subject, and refuses one outside such a branch (src/flows/codegen/emit.ts →
 * castSubjects). The flow is a hand-made model document in the shape model.mdp stores, so the test
 * needs no app: `Shop.SUB_Customer_FromUser` splits on `$currentUser`; its `Shop.Customer` branch
 * casts it to `$Customer` and returns it, every other branch returns empty.
 */
import { describe, expect, it } from "vitest";
import { readFlow } from "../../src/flows/read.ts";
import { CodegenRefusal, emitFlow } from "../../src/flows/codegen/index.ts";

const id = (n: number) => ({ $binary: `id${String(n).padStart(2, "0")}AAAAAAAAAAAAAAAAAA==` });
const flowLine = (n: number, from: number, to: number, cases: unknown[] = []) => ({
  $ID: id(n), $Type: "Microflows$SequenceFlow", CaseValues: cases, OriginPointer: id(from), DestinationPointer: id(to), IsErrorHandler: false,
});
const inheritance = (n: number, entity: string) => ({ $ID: id(n), $Type: "Microflows$InheritanceCase", StringRepresentation: entity || "(empty)", Value: entity });
const cast = (n: number) => ({
  $ID: id(n), $Type: "Microflows$ActionActivity", Caption: "Cast object", Disabled: false,
  Action: { $ID: id(n + 50), $Type: "Microflows$CastAction", ErrorHandlingType: "Rollback", VariableName: "Customer" },
});

/** start(1) → split(3) ─Customer→ cast(4) → end $Customer(2); ─User / (empty)→ merge(6) → end empty(5). */
function doc(withSplit: boolean) {
  const objects: unknown[] = [
    { $ID: id(1), $Type: "Microflows$StartEvent" },
    { $ID: id(2), $Type: "Microflows$EndEvent", ReturnValue: "$Customer" },
    cast(4),
  ];
  const flows: unknown[] = [flowLine(12, 4, 2)];
  if (withSplit) {
    objects.push(
      { $ID: id(3), $Type: "Microflows$InheritanceSplit", SplitVariableName: "currentUser", Caption: "Which user" },
      { $ID: id(5), $Type: "Microflows$EndEvent", ReturnValue: "empty" },
      { $ID: id(6), $Type: "Microflows$ExclusiveMerge" },
    );
    flows.push(
      flowLine(10, 1, 3),
      flowLine(11, 3, 4, [inheritance(20, "Shop.Customer")]),
      flowLine(13, 6, 5),
      flowLine(14, 3, 6, [inheritance(21, "System.User")]),
      flowLine(15, 3, 6, [inheritance(22, "")]),
    );
  } else flows.push(flowLine(10, 1, 4));
  return {
    $ID: id(0), $Type: "Microflows$Microflow", Name: "SUB_Customer_FromUser", QualifiedName: "Shop.SUB_Customer_FromUser",
    ReturnType: "Shop.Customer", ModelerAllowedUserRoles: [],
    ObjectCollection: { $ID: id(99), $Type: "Microflows$MicroflowObjectCollection", Objects: objects },
    SequenceFlows: flows,
  };
}

describe("codegen: Cast object", () => {
  it("is the split's subject under the cast's name, inside the inheritance branch (the subject `$currentUser` is read once, as `subject`)", () => {
    const code = emitFlow(readFlow(doc(true) as never));
    expect(code).toMatch(/if \(f\.isA\(subject, "Shop\.Customer"\)\) \{\n\s*\/\/ Cast object\n\s*const Customer = subject;\n\s*return Customer;/);
  });

  it("is refused outside an inheritance split's branch", () => {
    expect(() => emitFlow(readFlow(doc(false) as never))).toThrow(CodegenRefusal);
    expect(() => emitFlow(readFlow(doc(false) as never))).toThrow(/a Cast object outside an inheritance split's branch/);
  });
});
