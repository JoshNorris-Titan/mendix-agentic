/**
 * Gate 3 R3 — an action's `canExecute` depends on the viewing role.
 *
 * The page compiler writes the roles allowed to run an action into the action itself
 * (`ActionProperty({ action: { config: { allowedRoles } } })`), and the client's ActionProperty
 * (install mendix/ActionProperty.js) computes
 *   canExecute = (hasAnyAllowedRole && !(namedUser && guest)) || (guest && !hasAnyAllowedRole)
 * — false for any NAMED role outside the list (the guest gets the login dialog instead).
 *
 * ORACLE: the rule above, written here from the client code. The DOM consequence is checked against the
 * real core Container (a clickable container needs `onClick.canExecute`, mendix/widgets/web/Container.js).
 *
 * Suite test (SPB-172): split from the R3 half of WebCoQuote's test/S4/gates.test.tsx — a SYNTHETIC
 * action table with made-up roles, its examples, and the real Container. Nothing is picked from the
 * app. What stays with each app (Titan Time's test/S4/action-roles.test.tsx): its action table against
 * a fresh read of its build and canExecute on its own compiled pages' actions — on a stale
 * fixtures/data/gates.json those fail, and the table is that app's to rebuild.
 */
import { Container as MxContainer } from "mendix/widgets/web/Container";
import { describe, expect, it } from "vitest";
import { Container } from "../../../src/components/index.ts";
import type { UserRole } from "../../../src/context.ts";
import { createRuntime, MirrorRuntime } from "../../../src/data/index.ts";
import { actionExecutable, type GateTable } from "../../../src/data/gates.ts";
import { golden } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";

interface ActionConfig {
  allowedRoles?: string[];
  namedUser?: boolean;
}

/** The client's canExecute (ActionProperty.js; hasSomeRole(undefined) → true). The guest is Anonymous. */
function clientCanExecute(config: ActionConfig, role: string): boolean {
  const hasAnyAllowedRole = config.allowedRoles === undefined ? true : config.allowedRoles.includes(role);
  const guest = role === "Anonymous";
  const isAuthorized = hasAnyAllowedRole && !((config.namedUser ?? false) && guest);
  const showsLoginDialog = guest && !hasAnyAllowedRole;
  return isAuthorized || showsLoginDialog;
}

// A SYNTHETIC action table: a clickable container only RoleA may run, one any named user of the two may.
const PAGE = "Sample.Actions";
const ROLES = ["SampleRoleA", "SampleRoleB", "Anonymous"] as const;
const ACTIONS: GateTable = {
  staleness: "build-stale",
  builtFrom: { checkout: "synthetic", builtAt: "2026-10-09T00:00:00.000Z", mtimes: {}, newestMtime: "", oldestMtime: "" },
  gates: {},
  actions: {
    [`p.${PAGE}.cardA`]: { file: `pages/${PAGE}.js`, properties: { onClick: { allowedRoles: ["SampleRoleA"] } } },
    [`p.${PAGE}.cardNamedOnly`]: { file: `pages/${PAGE}.js`, properties: { onClick: { allowedRoles: ["SampleRoleA", "SampleRoleB"], namedUser: true } } },
  },
};

describe("R3 DataResolver.canExecute follows the client's rule, per role (a synthetic table)", () => {
  it("for every restricted action of the table, every role", () => {
    const wrong: string[] = [];
    for (const [widgetId, entry] of Object.entries(ACTIONS.actions!)) {
      for (const role of ROLES) {
        const { resolver } = createRuntime({ page: PAGE, role: role as UserRole, gates: ACTIONS });
        for (const [property, gate] of Object.entries(entry.properties)) {
          const got = resolver.canExecute({ action: true, widget: { name: widgetId.split(".").pop()!, widgetId }, scope: undefined, property });
          const want = clientCanExecute(gate, role);
          if (got !== want) wrong.push(`${widgetId}.${property} as ${role}: mirror ${got}, client ${want}`);
          expect(actionExecutable(gate, role as UserRole)).toBe(want);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("examples: an excluded named role cannot execute, an allowed role and the guest can; a namedUser action refuses the guest", () => {
    const can = (role: string, name: string) =>
      createRuntime({ page: PAGE, role: role as UserRole, gates: ACTIONS }).resolver.canExecute({ action: true, widget: { name, widgetId: `p.${PAGE}.${name}` }, scope: undefined, property: "onClick" });
    expect(can("SampleRoleB", "cardA")).toBe(false);
    expect(can("SampleRoleA", "cardA")).toBe(true);
    expect(can("Anonymous", "cardA")).toBe(true); // the guest: login dialog
    expect(can("SampleRoleB", "cardNamedOnly")).toBe(true);
    expect(can("Anonymous", "cardNamedOnly")).toBe(true); // not allowed + guest → login dialog, still executable
    // A widget or property with no roles in the table stays executable.
    expect(can("SampleRoleB", "anything")).toBe(true);
  });
});

// The DOM consequence, against the REAL Container: a card as a role that may not run its action.
const CARD_ACTION = { $Type: "Pages$PageClientAction", pageSettings: { page: "Sample.Somewhere" } };
for (const [role, canExecute] of [
  ["SampleRoleB", false],
  ["SampleRoleA", true],
  ["Anonymous", true],
] as const) {
  golden({
    name: `R3 cardA as ${role} — ${canExecute ? "clickable" : "NOT clickable"} (real Container, canExecute ${canExecute})`,
    oracle: () => <MxContainer class="mx-name-cardA card" renderMode="div" tabIndex={0} onClick={S.action({ canExecute })} content={[]} ariaHidden={false} />,
    mirror: () => (
      <MirrorRuntime page={PAGE} role={role as UserRole} banner={false} gates={ACTIONS}>
        <Container name="cardA" class="card" renderMode="Div" tabIndex={0} onClickAction={CARD_ACTION} />
      </MirrorRuntime>
    ),
  });
}
