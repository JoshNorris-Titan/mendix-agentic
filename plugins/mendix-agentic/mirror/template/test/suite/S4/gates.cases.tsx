/**
 * S4 — role gates and `?role=`.
 *
 * - The gate table's lookup: a widget with no entry is allowed for every role; a snippet placed more
 *   than once (`…$visibility.N`) is found under its unsuffixed id.
 * - `?role=` switches gates: a widget gated to one role shows for it and not for another; the guest
 *   sees only what is not gated away from it; an explicit role prop wins over `?role=`; an unknown
 *   `?role=` falls back to the default role AND shows an unresolved marker.
 * - chooseRole: prop → `?role=` → page default → dataset default → fallback.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S4/gates.test.tsx. The gates are
 * a SYNTHETIC table (the `gates` prop of <MirrorRuntime>, the same shapes the build writes) on a
 * made-up page, so it needs no gated widget of the app's. `?role=` only takes the app's own roles, so
 * the roles are picked from it: its first two non-guest roles (src/context.ts → USER_ROLES, model
 * order) — NOT RUN with fewer than two; the guest case runs when the app has the Anonymous role.
 * Whether the app's own gate table equals a fresh read of its build stays with each app for now
 * (SPB-172: it fails on a stale gates.json, which is that app's to rebuild).
 */
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ActionButton, Container } from "../../../src/components/index.ts";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import { MirrorRuntime } from "../../../src/data/MirrorRuntime.tsx";
import { SAMPLE_DATA, type Dataset } from "../../../src/data/dataset.ts";
import { gateFor, roleAllowed, type GateTable } from "../../../src/data/gates.ts";
import { DEFAULT_ROLE } from "../../../src/data/runtime.ts";
import { chooseRole, roleParam, withRole } from "../../../src/data/session.ts";
import { findUnresolved, UNRESOLVED_ATTR } from "../../../src/data/unresolved.ts";
import { render, type Rendered } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";

const PAGE = "Sample.Gated";
const NAMED = USER_ROLES.filter((r) => r !== "Anonymous");
const A = NAMED[0] as UserRole;
const B = NAMED[1] as UserRole;
const GUEST = USER_ROLES.includes("Anonymous" as UserRole) ? ("Anonymous" as UserRole) : undefined;
const TOO_FEW = NAMED.length < 2 ? `the app has fewer than two non-guest user roles (${NAMED.join(", ") || "none"})` : undefined;

/** A synthetic gate table: a button only A may see, and one both A and B may. */
const GATES: GateTable = {
  staleness: "build-stale",
  builtFrom: { checkout: "synthetic", builtAt: "2026-10-09T00:00:00.000Z", mtimes: {}, newestMtime: "", oldestMtime: "" },
  gates: {
    [`p.${PAGE}.btnAOnly`]: { roles: [A], file: `pages/${PAGE}.js`, combined: false },
    [`p.${PAGE}.btnNamed`]: { roles: [A, B], file: `pages/${PAGE}.js`, combined: true },
  },
  actions: {},
};

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  document.body.innerHTML = "";
});

async function renderAs(search: string, children: ReactNode): Promise<Rendered> {
  mounted = await render(
    <MirrorRuntime page={PAGE} search={search} gates={GATES}>
      {children}
    </MirrorRuntime>,
  );
  return mounted;
}

const page = (
  <Container name="cntActions">
    <ActionButton name="btnAOnly">A only</ActionButton>
    <ActionButton name="btnNamed">Named</ActionButton>
    <ActionButton name="btnOpen">Open</ActionButton>
  </Container>
);
const shown = (r: Rendered, name: string) => r.container.querySelector(`.mx-name-${name}`) !== null;

describe("S4 gate table lookup", () => {
  it("a widget with no entry is ungated and allowed for every role; gateFor finds an entry, also under a repeated snippet's suffixed id", () => {
    for (const r of USER_ROLES) expect(roleAllowed(undefined, r)).toBe(true);
    expect(gateFor(GATES, `p.${PAGE}.btnAOnly`)?.roles).toEqual([A]);
    expect(gateFor(GATES, `p.${PAGE}.txtNobodyGated`)).toBeUndefined();
    // a snippet placed more than once compiles to `…$visibility.N`; the table is keyed without the suffix
    expect(gateFor({ ...GATES, gates: { "p.X.Snip.btn": GATES.gates[`p.${PAGE}.btnAOnly`]! } }, "p.X.Snip.btn.792")).toBeDefined();
  });
});

describe("S4 roles — ?role= switches gates", () => {
  it("a widget gated to one role shows for ?role= that role (with the one gated to two, and the ungated one)", async (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    const r = await renderAs(`?role=${A}`, page);
    expect([shown(r, "btnAOnly"), shown(r, "btnNamed"), shown(r, "btnOpen")]).toEqual([true, true, true]);
  });

  it("… and is absent for ?role= another role (the button gated to both, and the ungated one, stay)", async (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    const r = await renderAs(`?role=${B}`, page);
    expect([shown(r, "btnAOnly"), shown(r, "btnNamed"), shown(r, "btnOpen")]).toEqual([false, true, true]);
  });

  it("the guest (Anonymous) sees only what is not gated away from it", async (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    if (!GUEST) return notHere(ctx, "the app has no Anonymous user role");
    const r = await renderAs(`?role=${GUEST}`, page);
    expect([shown(r, "btnAOnly"), shown(r, "btnNamed"), shown(r, "btnOpen")]).toEqual([false, false, true]);
  });

  it("an explicit role prop wins over ?role= (for tests)", async (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    mounted = await render(
      <MirrorRuntime page={PAGE} role={B} search={`?role=${A}`} gates={GATES}>
        {page}
      </MirrorRuntime>,
    );
    expect(shown(mounted, "btnAOnly")).toBe(false);
  });

  it("an unknown ?role= falls back to the default role AND shows an unresolved marker", async (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    const fallback = chooseRole({ search: "", dataset: SAMPLE_DATA, page: PAGE }).role;
    const r = await renderAs("?role=Wizard", page);
    expect(shown(r, "btnAOnly"), `the default role ${fallback}`).toBe(fallback === A);
    expect(shown(r, "btnNamed"), `the default role ${fallback}`).toBe(fallback === A || fallback === B);
    expect(r.container.querySelector(`[${UNRESOLVED_ATTR}]`)?.textContent).toContain("?role=Wizard is not a user role");
    expect(findUnresolved(r.container).length).toBe(1);
  });

  it("chooseRole: prop → ?role= → page default → dataset default → fallback", (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    const data: Dataset = { now: "2026-09-09T10:30:00", defaultRole: A, users: {}, objects: {}, pages: { [PAGE]: { defaultRole: B } } };
    expect(chooseRole({ role: A, search: `?role=${B}` })).toEqual({ role: A, from: "prop" });
    expect(chooseRole({ search: `?x=1&role=${B}` })).toEqual({ role: B, from: "url" });
    expect(chooseRole({ search: "", dataset: data, page: PAGE })).toEqual({ role: B, from: "page-default" });
    expect(chooseRole({ search: "", dataset: data, page: "Sample.Other" })).toEqual({ role: A, from: "dataset-default" });
    expect(chooseRole({ search: "" })).toEqual({ role: DEFAULT_ROLE, from: "fallback" });
    expect(roleParam(`?role=${B}&w=400`)).toBe(B);
    expect(withRole(`?page=Home&role=${B}`, "Anonymous")).toBe("?page=Home&role=Anonymous");
  });
});
