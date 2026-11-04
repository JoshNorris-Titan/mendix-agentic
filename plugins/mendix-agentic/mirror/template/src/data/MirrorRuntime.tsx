/**
 * <MirrorRuntime> — installs everything a mirror page reads at render time, in one place:
 * the page name (PageContext), the session (role + role gates), the expression evaluator and the
 * data resolver (src/context.ts), plus the unresolved-marker banner. S5 wraps every page in it.
 *
 *   <MirrorRuntime page="Shop.Customer_NewEdit">          ← role from ?role=, else the defaults
 *     <Container name="cntPage" …>…</Container>
 *   </MirrorRuntime>
 *
 *   <MirrorRuntime page="Shop.Order_Overview" role="Administrator" now="2026-09-09T10:30">  ← tests
 *
 * Props:
 *   page        qualified page name; widget ids become `p.{page}.{name}` (the compiled ids, so the
 *               role gates and markers line up with deployment/web/pages/{page}.js)
 *   role        pins the role (tests); otherwise src/data/session.ts → chooseRole
 *   search      the URL search string to read `?role=` and `?case=` from (default: window.location.search)
 *   case        pins the page case (src/data/cases.ts); otherwise `?case=` in the search, else the default case
 *   data        the dataset (default fixtures/data/sample.json)
 *   parameters  page parameter bindings, overriding the dataset's and the ones a navigation carried
 *               (./navigation.ts — `Show page` passes its objects to the page it opens)
 *   bindings    data-source bindings by widget name (or `<widget>#<property>`), overriding the dataset's
 *   now         the clock (default: the dataset's `now`)
 *   gates       the role-gate table (default APP_GATES: fixtures/data/gates.json plus gates.proposed.json)
 *   registry    an UnresolvedRegistry to record into (default: a new one per runtime)
 *   world       the world (./world.ts) whose session the page reads and writes — default: the page
 *               document's world when one is installed for this dataset, else a world of this
 *               runtime's own (so no test shares state with another)
 *   flows       the flow tables (overrides, generated) — tests register overrides here
 *   banner      false hides the unresolved banner (the in-place markers and the registry remain)
 *
 * The page re-renders from the world's session: <MirrorRuntime> subscribes to the session's version
 * counter (useSyncExternalStore) and builds a runtime for every version — M5 P1, replacing the single
 * useMemo. The world lives outside React, so a remount (the page document's `popstate`) keeps it.
 * The registry is rebuilt — empty — when page, role, the search, data or the registry prop change
 * (pass stable objects), never on a new version: a marker stays listed once recorded.
 */
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { DataContext, ExpressionContext, PageContext, SessionContext, type UserRole } from "../context.ts";
import type { FlowsOptions } from "../flows/registry.ts";
import { caseParam } from "./cases.ts";
import { SAMPLE_DATA, type Binding, type Dataset } from "./dataset.ts";
import type { GateTable } from "./gates.ts";
import { carriedArguments } from "./navigation.ts";
import { createRuntime, type MirrorRuntimeParts } from "./runtime.ts";
import { chooseRole } from "./session.ts";
import { signedIn, subscribeSignIn } from "./signin.ts";
import { parseDate } from "./store.ts";
import { createWorld, documentWorld, type MirrorWorld } from "./world.ts";
import {
  UNRESOLVED_ATTR,
  UNRESOLVED_CLASS,
  UNRESOLVED_ENTRY_ATTR,
  UNRESOLVED_TEXT,
  UnresolvedRegistry,
} from "./unresolved.ts";

export interface MirrorRuntimeProps {
  page: string;
  role?: UserRole;
  search?: string;
  case?: string;
  data?: Dataset;
  parameters?: Readonly<Record<string, Binding>>;
  bindings?: Readonly<Record<string, Binding>>;
  now?: Date | string;
  gates?: GateTable;
  registry?: UnresolvedRegistry;
  world?: MirrorWorld;
  flows?: Pick<FlowsOptions, "overrides" | "generated">;
  banner?: boolean;
  children?: ReactNode;
}

/** The world a runtime uses (see the header): the prop, the document world for this dataset, else its own. */
function useWorld(prop: MirrorWorld | undefined, data: Dataset): MirrorWorld {
  // This runtime's own worlds, by dataset — held in state, so they live exactly as long as the
  // component (a test's unmount drops them). Filled at most once per dataset.
  const [own] = useState(() => new Map<Dataset, MirrorWorld>());
  if (prop) return prop;
  const doc = documentWorld();
  if (doc && doc.dataset === data) return doc;
  let world = own.get(data);
  if (!world) {
    world = createWorld(data);
    own.set(data, world);
  }
  return world;
}

/** Builds the runtime parts for the props (exported for tests and scripts that need the parts). */
export function useMirrorRuntimeParts(props: Omit<MirrorRuntimeProps, "children" | "banner">): MirrorRuntimeParts {
  const data = props.data ?? SAMPLE_DATA;
  const search = props.search ?? globalThis.location?.search;
  const now = typeof props.now === "string" ? props.now : props.now?.getTime();
  const pageCase = props.case ?? caseParam(search);
  const world = useWorld(props.world, data);
  const version = useSyncExternalStore(world.subscribe, world.version, world.version);
  // Who is signed in, as a subscribed value: signing in or out changes BOTH the role and
  // `$currentUser` below, so the tree has to re-render on it exactly as it does on a world change.
  const login = useSyncExternalStore(subscribeSignIn, signedIn, signedIn);
  const { role, account, registry } = useMemo(() => {
    const choice = chooseRole({ role: props.role, search, dataset: data, page: props.page, signedIn: login });
    const registry = props.registry ?? new UnresolvedRegistry();
    if (choice.problem) {
      registry.record({ widgetId: `page ${props.page}`, widget: "(role)", kind: "role", reason: `${choice.problem}; showing ${choice.role}`, status: "unresolved" });
    }
    return { role: choice.role, account: choice.account, registry };
  }, [props.page, props.role, search, data, props.registry, login]);
  // A navigation's arguments belong to the page it opened, and only until something else opens it:
  // read on every render, never memoized, so a second navigation to the SAME page with different
  // arguments is not served the first one's (the memo key below sees the object change).
  const carried = carriedArguments(props.page);
  // Memoized on its own: the merge below would otherwise be a NEW object every render, and the
  // runtime memo underneath it keys on this — every render would rebuild the whole runtime.
  // `carriedArguments` returns the stored object itself, so its identity is stable between
  // navigations, which is exactly when this should change.
  const parameters = useMemo(
    () => (props.parameters && carried ? { ...carried, ...props.parameters } : (props.parameters ?? carried)),
    [props.parameters, carried],
  );
  return useMemo(
    () =>
      createRuntime({
        page: props.page,
        role,
        dataset: data,
        registry,
        world,
        version,
        // Set only when the sign-in picked the role (src/data/session.ts); otherwise the runtime
        // stays on the dataset's one account per role.
        ...(account !== undefined ? { user: account } : {}),
        ...(pageCase !== undefined ? { case: pageCase } : {}),
        // The page parameters: what the navigation that opened this page carried (./navigation.ts),
        // overridden by the prop where a test or a hand-built page pins them.
        ...(parameters ? { parameters } : {}),
        ...(props.bindings ? { bindings: props.bindings } : {}),
        ...(now !== undefined ? { now: typeof now === "string" ? parseDate(now) : new Date(now) } : {}),
        ...(props.gates ? { gates: props.gates } : {}),
        ...(props.flows ? { flows: props.flows } : {}),
      }),
    // A new version of the session is a new runtime over it.
    [props.page, role, account, registry, world, version, pageCase, data, parameters, props.bindings, now, props.gates, props.flows],
  );
}

export function MirrorRuntime(props: MirrorRuntimeProps): ReactNode {
  const parts = useMirrorRuntimeParts(props);
  return (
    <PageContext.Provider value={{ qualifiedName: props.page }}>
      <SessionContext.Provider value={parts.session}>
        <ExpressionContext.Provider value={parts.evaluator}>
          <DataContext.Provider value={parts.resolver}>
            {props.children}
            {props.banner === false ? null : <UnresolvedBanner registry={parts.registry} />}
          </DataContext.Provider>
        </ExpressionContext.Provider>
      </SessionContext.Provider>
    </PageContext.Provider>
  );
}

const BANNER_STYLE = {
  position: "fixed",
  left: "8px",
  bottom: "8px",
  zIndex: 2147483647,
  maxWidth: "min(720px, calc(100vw - 16px))",
  maxHeight: "40vh",
  overflow: "auto",
  padding: "8px 12px",
  background: "#fff3cd",
  color: "#1f1f1f",
  border: "2px solid #d97706",
  borderRadius: "4px",
  font: "12px/1.4 ui-monospace, Consolas, monospace",
  // IT MUST NOT EAT CLICKS. It is a fixed overlay at the bottom-left of the page, and now that the
  // mirror is driven (the menu navigates, the login page is filled in) it sat on top of whatever is
  // there and swallowed every click — the profile menu's Sign Out, among others. It is a notice, so
  // the pointer goes through it; its own scrollbar and text selection are given back below.
  pointerEvents: "none",
} as const;

/** The banner's own content takes the pointer back, so it can still be scrolled and selected. */
const BANNER_CONTENT_STYLE = { pointerEvents: "auto" } as const;

/** The unresolved banner (see src/data/unresolved.ts). Renders nothing while the registry is empty. */
export function UnresolvedBanner({ registry }: { registry: UnresolvedRegistry }): ReactNode {
  const entries = useSyncExternalStore(registry.subscribe, registry.entries, registry.entries);
  if (entries.length === 0) return null;
  return (
    <div {...{ [UNRESOLVED_ATTR]: String(entries.length) }} role="alert" style={BANNER_STYLE}>
      <style>{`.${UNRESOLVED_CLASS}{outline:2px dashed #d97706 !important;outline-offset:1px}`}</style>
      <div style={BANNER_CONTENT_STYLE}>
        <strong>
          {UNRESOLVED_TEXT} ({entries.length}) — the mirror could not work these out
        </strong>
        <ul style={{ margin: "4px 0 0", paddingLeft: "18px" }}>
          {entries.map((e, i) => (
            <li key={i} {...{ [UNRESOLVED_ENTRY_ATTR]: e.widgetId }}>
              {e.widget} · {e.kind}
              {e.status === "error" ? " (error)" : ""} · {e.reason}
              {e.source !== undefined ? ` · ${e.source.replace(/\s+/g, " ").slice(0, 160)}` : ""}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
