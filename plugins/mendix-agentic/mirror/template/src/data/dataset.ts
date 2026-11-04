/**
 * The sample dataset's shape (fixtures/data/sample.json) and the default dataset.
 *
 *   now          the clock every expression sees ([%CurrentDateTime%], [%BeginOfCurrentDay%], …) — fixed,
 *                so screenshots are stable; local wall-clock time
 *   defaultRole  the role when neither a prop nor `?role=` names one
 *   users        role → the `$id` of the account that is "the current user" for that role
 *   objects      entity → sample objects (src/data/store.ts describes the object format)
 *   pages        per page: `parameters` (page parameter name → binding), `dataSources` (widget name →
 *                binding, for data sources the mirror cannot run: microflows, nanoflows, listen-to;
 *                `<widget>#<property>` pins one property of a pluggable widget, e.g. its association value),
 *                `defaultRole`
 *   documents    the same `dataSources` for a layout's or snippet's widgets, keyed by the layout /
 *                snippet (its widget ids are `l.{document}.{name}` / `p.{document}.{name}`)
 *   microflows   microflow / nanoflow name → binding: what that data-source flow returns wherever it
 *                is used (e.g. Admin.SUB_GetMyAccount → the viewer's account), when no widget
 *                binding says otherwise
 *
 * A Binding is an object `$id`, `null` (no object), an array of ids (a list), "$currentUser", or a
 * choice: `{ "byRole": { "<Role>": <binding> }, "byScope": { "<$id>": <binding> }, "default": <binding> }`
 * — `byRole` for data that depends on who is looking (a microflow that returns "my account"),
 * `byScope` for a data source inside a list item whose result depends on the item (keyed by the
 * `$id` of the object in scope, e.g. a per-row totals microflow). `byScope` is tried first.
 * S9 added `byCase: { "<case>": <binding> }` — for a page opened more than one way (an existing
 * object vs a new one), picked by `?case=<case>` (src/data/cases.ts). Order: byScope, byCase,
 * byRole, default.
 */
import sampleJson from "../../fixtures/data/sample.json";
import type { UserRole } from "../context.ts";
import type { DatasetObjects } from "./store.ts";

export type Binding =
  | string
  | null
  | readonly string[]
  | {
      readonly byRole?: Partial<Record<UserRole, Binding>>;
      readonly byScope?: Readonly<Record<string, Binding>>;
      readonly byCase?: Readonly<Record<string, Binding>>;
      readonly default?: Binding;
    };

/** A binding with its choices made. */
export type ResolvedBinding = string | null | readonly string[];

export interface PageData {
  readonly parameters?: Readonly<Record<string, Binding>>;
  readonly dataSources?: Readonly<Record<string, Binding>>;
  readonly defaultRole?: UserRole;
}

export interface Dataset {
  readonly $comment?: string;
  readonly now: string;
  readonly defaultRole: UserRole;
  readonly users: Readonly<Record<UserRole, string>>;
  readonly objects: DatasetObjects;
  readonly pages: Readonly<Record<string, PageData>>;
  readonly documents?: Readonly<Record<string, Pick<PageData, "dataSources">>>;
  readonly microflows?: Readonly<Record<string, Binding>>;
}

/**
 * The dataset in fixtures/data/sample.json.
 *
 * FROZEN AT MODULE LOAD, and that is only safe in the browser. This is a static ESM import: Vite
 * re-transforms the JSON and re-renders the page when the file changes, so a browser consumer is
 * always current. A NODE process is not — the value it got when its module graph loaded is the
 * value it keeps for its whole life, which in `shot --serve` is hours (src/app/shot-daemon.ts).
 * A long-lived Node reader of the SAMPLE DATA must therefore read the file per request instead:
 * `readRoleDefaults` and `hasSampleData` (src/app/shot-core.ts → `sampleDataFile`) both do, and
 * `hasSampleData` gates a shot's unresolved-marker refusal, so a stale copy there hands back a
 * screenshot that looks right and is not.
 */
export const SAMPLE_DATA: Dataset = sampleJson as unknown as Dataset;

/** Makes a binding's choices (scope, then case, then role, then default). `undefined` = no binding at all. */
export function bindingFor(binding: Binding | undefined, role: UserRole | undefined, scopeId?: string, pageCase?: string): ResolvedBinding | undefined {
  if (binding === undefined) return undefined;
  if (binding === null || typeof binding === "string" || Array.isArray(binding)) return binding as ResolvedBinding;
  const b = binding as { byRole?: Partial<Record<UserRole, Binding>>; byScope?: Record<string, Binding>; byCase?: Record<string, Binding>; default?: Binding };
  const pick =
    scopeId !== undefined && b.byScope && scopeId in b.byScope
      ? b.byScope[scopeId]
      : pageCase !== undefined && b.byCase && pageCase in b.byCase
        ? b.byCase[pageCase]
        : role !== undefined && b.byRole && role in b.byRole
          ? b.byRole[role]
          : b.default;
  return bindingFor(pick, role, scopeId, pageCase);
}
