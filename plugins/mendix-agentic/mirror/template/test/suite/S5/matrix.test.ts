// @vitest-environment node
/**
 * S5 — the shot matrix: widths × roles, with roles only where the page's gates differ
 * (src/app/matrix.ts), and how `shot` plans its shots (src/app/shot-core.ts → planShots).
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S5/matrix.test.ts. The cases run
 * on a SYNTHETIC page and gate table; the roles are the app's own (src/context.ts → USER_ROLES, model
 * order), since the matrix groups exactly those: its first two non-guest roles are gated apart, every
 * other role sees nothing — NOT RUN with fewer than two non-guest roles. What the app's real pages
 * group into stays with each app. Picks from the app: its layout's compiled menu (NOT RUN when it has
 * none).
 */
import { describe, expect, it } from "vitest";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import type { GateTable } from "../../../src/data/gates.ts";
import { RESPONSIVE_MENU } from "../../../src/layouts/navigation.ts";
import { gatesForPage, roleGroups, WIDTHS } from "../../../src/app/matrix.ts";
import { planShots } from "../../../src/app/shot-core.ts";
import type { MirroredPage } from "../../../src/pages/registry.ts";
import { notHere } from "../support/not-here.ts";

const NAMED = USER_ROLES.filter((r) => r !== "Anonymous");
const A = NAMED[0] as UserRole;
const B = NAMED[1] as UserRole;
/** Every role but A and B, in USER_ROLES order: they see none of the synthetic gates. */
const REST = USER_ROLES.filter((r) => r !== A && r !== B);
const TOO_FEW = NAMED.length < 2 ? `the app has fewer than two non-guest user roles (${NAMED.join(", ") || "none"})` : undefined;

/** A synthetic page with no menu (so only the gates differ), and a layout of its own. */
const SYNTH: MirroredPage = { name: "Sample.Synthetic", title: "Synthetic", layout: "Sample.Layout", kind: "content", documents: ["Sample.Layout"], menu: false };
const base: Omit<GateTable, "gates"> = {
  staleness: "build-stale",
  builtFrom: { checkout: "synthetic", builtAt: "2026-10-09T00:00:00.000Z", mtimes: {}, newestMtime: "", oldestMtime: "" },
  actions: {},
};
const TABLE: GateTable = {
  ...base,
  gates: {
    "p.Sample.Synthetic.btnBoth": { roles: [A, B], file: "t", combined: false },
    "p.Sample.Synthetic.btnA": { roles: [A], file: "t", combined: false },
    "l.Sample.Layout.btnLayoutA": { roles: [A], file: "t", combined: false },
    "p.Sample.Other.btn": { roles: [B], file: "t", combined: false },
  },
};

describe("role groups from the gate table (and the layout's menu)", () => {
  it("gates differ by role → one group per distinct visible set, each with its own visible gates (another page's gate is ignored)", (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    expect(gatesForPage(SYNTH, TABLE)).toEqual(["l.Sample.Layout.btnLayoutA", "p.Sample.Synthetic.btnA", "p.Sample.Synthetic.btnBoth"]);
    const groups = roleGroups(SYNTH, TABLE, { defaultRole: B }, []);
    const want: Array<[UserRole, UserRole[]]> = [
      [A, [A]],
      [B, [B]],
    ];
    if (REST.length > 0) want.push([REST[0]!, REST]);
    // groups come in the order their first role has in USER_ROLES
    want.sort((x, y) => USER_ROLES.indexOf(x[1][0]!) - USER_ROLES.indexOf(y[1][0]!));
    expect(groups.map((g) => [g.representative, g.roles])).toEqual(want);
    const byRole = Object.fromEntries(groups.map((g) => [g.representative, g.visible]));
    expect(byRole[A]!.gates).toEqual(["l.Sample.Layout.btnLayoutA", "p.Sample.Synthetic.btnA", "p.Sample.Synthetic.btnBoth"]);
    expect(byRole[B]!.gates).toEqual(["p.Sample.Synthetic.btnBoth"]);
    if (REST.length > 0) expect(byRole[REST[0]!]).toEqual({ gates: [], menu: [] });
  });

  it("roles whose visible set is identical produce one group, shot as the page's default role when it is in it (a gate and a menu item both see)", (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    const page: MirroredPage = { ...SYNTH, menu: true };
    const table: GateTable = { ...base, gates: { "p.Sample.Synthetic.btn": { roles: [A, B], file: "t", combined: false } } };
    const menu = [{ caption: "Queue", action: { allowedRoles: [A, B] } }];
    const groups = roleGroups(page, table, { defaultRole: B }, menu);
    const both = groups.find((g) => g.roles.includes(A))!;
    expect(both.roles).toEqual(USER_ROLES.filter((r) => r === A || r === B));
    expect(both.representative, "the default role, in the group").toBe(B);
    expect(both.visible).toEqual({ gates: ["p.Sample.Synthetic.btn"], menu: ["Queue"] });
    expect(groups).toHaveLength(REST.length > 0 ? 2 : 1);
  });

  it("the menu the matrix reads is the layout's compiled menu (navigation.ts)", (ctx) => {
    if (RESPONSIVE_MENU.length === 0) return notHere(ctx, "the app's layouts have no compiled Responsive menu (fixtures/data/navigation.json)");
    for (const m of RESPONSIVE_MENU) expect(typeof m.caption).toBe("string");
  });
});

describe("planShots", () => {
  it("default: ONE shot — 1280, the page's default role", (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    expect(planShots(SYNTH, {}, TABLE, { defaultRole: B }).map((s) => [s.width, s.height, s.role, s.roles])).toEqual([[1280, 800, B, [B]]]);
    expect(planShots(SYNTH, {}, TABLE, { defaultRole: A, pages: { [SYNTH.name]: { defaultRole: B } } }).map((s) => s.role), "the page's own default wins").toEqual([B]);
  });

  it("--role / --width pin one shot", (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    expect(planShots(SYNTH, { role: A, width: 390 }, TABLE, { defaultRole: B }).map((s) => [s.width, s.height, s.role])).toEqual([[390, 844, A]]);
  });

  it("--all: every width × every role group; --all --role pins the role axis", (ctx) => {
    if (TOO_FEW) return notHere(ctx, TOO_FEW);
    const groups = roleGroups(SYNTH, TABLE, { defaultRole: B });
    const all = planShots(SYNTH, { all: true }, TABLE, { defaultRole: B });
    expect(all.map((s) => [s.width, s.role, s.roles])).toEqual(WIDTHS.flatMap((w) => groups.map((g) => [w.width, g.representative, g.roles])));
    expect(all).toHaveLength(WIDTHS.length * (REST.length > 0 ? 3 : 2));
    expect(planShots(SYNTH, { all: true, role: A }, TABLE, { defaultRole: B }).map((s) => [s.width, s.role])).toEqual(WIDTHS.map((w) => [w.width, A]));
  });
});
