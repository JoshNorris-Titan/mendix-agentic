/**
 * THE MIRROR WORLD — the mirror's state OUTSIDE React (M5 plan R1, D6): one seed, one ObjectSession
 * over it (./object-session.ts), the log of client effects flows asked for (src/flows/effects.ts), and
 * what every runtime over it shares — the database-read policy (./read-policy.ts) and the flow tables
 * (src/flows/registry.ts).
 * <MirrorRuntime> renders a page from a world and re-renders when the session's version changes; a
 * page (re)mounting — the page document re-renders on `popstate` — reads the same world, so
 * navigating does not lose anything.
 *
 * WHICH WORLD A RUNTIME USES (src/data/MirrorRuntime.tsx):
 *   - the `world` prop, when given (tests that share one across mounts);
 *   - else the DOCUMENT WORLD, when one is installed and holds the same dataset — the page document
 *     (src/app/PageDocument.tsx) installs one at boot, mirrored to sessionStorage;
 *   - else a fresh world of its own, for that runtime only. Tests and jsdom renders never install a
 *     document world, so nothing a test changes can reach another test: the seed is shared (it is
 *     frozen — storeFor below caches ONLY the seed), every session is not.
 *
 * SESSIONSTORAGE (the document world only): after every change to the committed layer, its
 * snapshot is written under STORAGE_KEY; at boot it is read back, so a dev-server reload keeps what
 * was committed (uncommitted changes are lost on a reload, as in the app). A snapshot of another
 * seed, or one that no longer checks against the domain model, is dropped with a console warning.
 * `reset()` drops the session — both layers and the effect log — and the stored snapshot: the
 * chrome's "reset" control (src/app/Chrome.tsx) does it through the storage key and a reload.
 *
 * A screenshot is a pure function of (model, seed, role, clock, case): `shot` opens every page in
 * a fresh browser context, whose sessionStorage is empty, so the page document's world starts from
 * the seed.
 */
import { SESSION_STORAGE_KEY } from "../app/routes.ts";
import type { Dataset } from "./dataset.ts";
import { appDomain, type DomainModel } from "./domain.ts";
import { ObjectSession, type SessionSnapshot } from "./object-session.ts";
import { DATABASE_READ_POLICY, type DatabaseReadPolicy } from "./read-policy.ts";
import { DataStore, isMirrorObject, parseDate } from "./store.ts";
import { EffectLog, recordingEffects, type ClientEffects } from "../flows/effects.ts";
import { GENERATED, type FlowCall, type FlowsOptions } from "../flows/registry.ts";

/** The sessionStorage key of the document world's committed layer (src/app/routes.ts: the shell removes it to reset). */
export const STORAGE_KEY = SESSION_STORAGE_KEY;

/** The part of the Web Storage API a world uses. */
export type WorldStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const storeCache = new WeakMap<Dataset, DataStore>();

/** The SEED for a dataset — built once per dataset object, frozen and sealed (./store.ts). Never a session's state. */
export function storeFor(dataset: Dataset, domain: DomainModel = appDomain()): DataStore {
  let s = storeCache.get(dataset);
  if (!s) {
    s = new DataStore(domain, dataset.objects, parseDate(dataset.now));
    storeCache.set(dataset, s);
  }
  return s;
}

export interface WorldOptions {
  /** Mirror the committed layer here (the page document passes sessionStorage). Default: none. */
  storage?: WorldStorage;
  /** Default STORAGE_KEY. */
  storageKey?: string;
  /** The database-read policy of every runtime over this world (./read-policy.ts). Default DATABASE_READ_POLICY; tests pin one. */
  databaseReadPolicy?: DatabaseReadPolicy;
  /** The flow tables every runtime over this world calls (src/flows/registry.ts). Default: the registered overrides and generated flows; tests add overrides. */
  flows?: Pick<FlowsOptions, "overrides" | "generated">;
}

/** What the shell shows about a world's session, and about the behaviour it simulated (R2). */
export interface WorldStatus {
  version: number;
  uncommitted: number;
  committed: number;
  effects: number;
  /**
   * The behaviour banner's provenance: how many flows are generated from the model, and which tier
   * answered each call this world has seen. A flow-derived value can then be traced to its tier.
   */
  flows: {
    /** Flows generated from the model and registered (src/flows/generated). */
    registered: number;
    /** Calls so far, by tier. */
    override: number;
    generated: number;
    binding: number;
    stub: number;
  };
}

export class MirrorWorld {
  readonly dataset: Dataset;
  readonly seed: DataStore;
  readonly objects: ObjectSession;
  readonly effects = new EffectLog();
  /** The policy every database-style read over this world uses (./read-policy.ts). */
  readonly databaseReadPolicy: DatabaseReadPolicy;
  /** The flow tables every runtime over this world calls (none given: the registered ones). */
  readonly flows: Pick<FlowsOptions, "overrides" | "generated">;
  private readonly storage: WorldStorage | undefined;
  private readonly key: string;
  private saved: unknown;
  /** One data source's result, and the external version it was computed at (see `runDataSource`). */
  private readonly dataSourceResults = new Map<string, { external: number; result: unknown } | { external: number; error: unknown }>();
  private readonly flowCalls = { override: 0, generated: 0, binding: 0, stub: 0 };

  constructor(dataset: Dataset, options: WorldOptions = {}) {
    this.dataset = dataset;
    this.seed = storeFor(dataset);
    this.storage = options.storage;
    this.key = options.storageKey ?? STORAGE_KEY;
    this.databaseReadPolicy = options.databaseReadPolicy ?? DATABASE_READ_POLICY;
    this.flows = options.flows ?? {};
    this.objects = new ObjectSession(this.seed, this.readSnapshot());
    this.saved = this.objects.savepoint().committed;
    if (this.storage) this.objects.subscribe(() => this.persist());
  }

  /** The session's version counter (what <MirrorRuntime> subscribes to). */
  version = (): number => this.objects.version();

  /**
   * Is every object of this data-source result still in the session, and has at least one of them
   * been edited? See `runDataSource` — this is what keeps a half-filled form's object alive.
   */
  private holdsEditedObjects(result: unknown): boolean {
    const objects = (Array.isArray(result) ? result : [result]).filter(isMirrorObject);
    if (objects.length === 0) return false;
    const view = this.objects.working();
    const now = objects.map((o) => view.get(o.$id));
    // Gone or replaced wholesale — nothing to preserve, so re-run.
    if (now.some((o) => o === undefined)) return false;
    // EDITED SINCE THE SOURCE RETURNED IT, by object IDENTITY. Every layer holds frozen objects and
    // every change builds a NEW one (./object-session.ts), so `view.get(id) !== theObjectWeReturned`
    // is exactly "somebody wrote to this object after the source produced it" — and nothing else.
    //
    // It must be identity and not "is in the uncommitted set": `create` writes into the working
    // layer, so a source that CREATES the object it returns — a `Shop.DS_Basket_Totals` that makes a
    // `Shop.BasketTotals` helper and returns it — is in that set from its very first run. Keyed on the
    // set, such a source is held from birth and never recomputes: the basket's total would freeze at
    // whatever it was when the page first rendered. Keyed on identity, it recomputes until somebody
    // types into the helper itself, which nobody does.
    return now.some((o, i) => o !== objects[i]);
  }

  /**
   * RUN THE DATA-SOURCE FLOWS ONCE AND THEN FREEZE (M5 plan R1). ONE code path for the dev server
   * and for `shot` / `diff`, so a screenshot stays a pure function of (model, seed, role, clock,
   * case) and Gate 3 never hands the reviewer two different renderings of the same page.
   *
   * A `DS_` microflow may WRITE, and many apps' do: a `Shop.DS_Order_Current` may fill its
   * `Shop.OrderSearch` helper's dates and create the customer's open order when there is none; a
   * `Shop.DS_Basket_Totals` may CREATE the helper object it returns. Re-running one on every
   * React pass would create a new object per pass and never settle, so a source runs once per
   * EXTERNAL change — a click, typing, a reset (ObjectSession.externalVersion) — and its result is
   * reused for every render in between. Its own writes are applied and the re-render is deferred to
   * a microtask (ObjectSession.duringRender), which is what makes the page show what the flow did
   * without re-rendering from inside a render.
   *
   * `key` must identify the call SITE and its scope: the same widget over two list items is two
   * data sources (a `Shop.DS_OrderLineCount`, once per order row).
   */
  runDataSource<T>(key: string, run: () => T): T {
    const external = this.objects.externalVersion();
    const cached = this.dataSourceResults.get(key);
    if (cached && cached.external === external) {
      if ("error" in cached) throw cached.error;
      return cached.result as T;
    }
    // EXCEPT WHERE RE-RUNNING WOULD THROW AWAY WHAT SOMEONE TYPED. A data source may CREATE the
    // object the page then edits — a login page's `<Module>.NACT_CreateLoginHelper` makes the empty
    // helper object the login form is a data view over. Typing is an external change, so the rule above would run
    // it again, hand the data view a NEW empty object, and the username would never survive its own
    // keystroke: the login page could not be filled in at all.
    //
    // So a result is kept when its objects are still there AND one of them has been WRITTEN TO SINCE
    // the source returned it. A source whose objects are untouched re-runs exactly as before, so a
    // recomputing `DS_` keeps recomputing even when it created the object it hands back. Only a
    // half-typed form holds its source still, which is what the client does — a data view runs its
    // source when it loads, not when you type into what it returned.
    //
    // KNOWN NARROWNESS: a LIST source is held by an edit to any one row, so a row created elsewhere
    // while a row is half-edited does not appear until the edit is committed or rolled back. That is
    // the same trade the form case needs and it is bounded by the edit; DIVERGENCES C31.
    if (cached && !("error" in cached) && this.holdsEditedObjects(cached.result)) return cached.result as T;
    // A FAILURE is remembered too, and for the same reason: a flow that writes and then throws
    // (a retrieve with no object to work from) would otherwise write again on every render.
    try {
      const result = this.objects.duringRender(run);
      this.dataSourceResults.set(key, { external, result });
      return result;
    } catch (error) {
      this.dataSourceResults.set(key, { external, error });
      throw error;
    }
  }

  /** Records which tier answered a flow call (the behaviour banner's provenance, R2). */
  recordFlowCall = (call: FlowCall): void => {
    this.flowCalls[call.source]++;
  };

  subscribe = (listener: () => void): (() => void) => this.objects.subscribe(listener);

  /** The ClientEffects a flow or action gets: recorded here, validation feedback applied to the session. */
  effectsFor(by?: string): ClientEffects {
    return recordingEffects(this.effects, (id, member, message) => this.objects.setValidation(id, member, message), by);
  }

  /** Drops the session — both layers, the effect log — and the stored snapshot. */
  reset(): void {
    this.storage?.removeItem(this.key);
    this.effects.clear();
    this.objects.clear();
    this.saved = this.objects.savepoint().committed;
  }

  status(): WorldStatus {
    const c = this.objects.changes();
    return {
      version: this.objects.version(),
      uncommitted: c.uncommitted.length,
      committed: c.committed.length,
      effects: this.effects.entries().length,
      flows: { registered: (this.flows.generated ?? GENERATED).size, ...this.flowCalls },
    };
  }

  private readSnapshot(): SessionSnapshot | undefined {
    if (!this.storage) return undefined;
    const text = this.storage.getItem(this.key);
    if (text === null) return undefined;
    try {
      const snapshot = JSON.parse(text) as SessionSnapshot;
      new ObjectSession(this.seed, snapshot); // throws for another seed or an object that no longer checks
      return snapshot;
    } catch (err) {
      console.warn(`[mirror] the stored session was dropped: ${err instanceof Error ? err.message : String(err)}`);
      this.storage.removeItem(this.key);
      return undefined;
    }
  }

  private persist(): void {
    const committed = this.objects.savepoint().committed;
    if (committed === this.saved) return;
    this.saved = committed;
    if (committed.size === 0) this.storage!.removeItem(this.key);
    else this.storage!.setItem(this.key, JSON.stringify(this.objects.snapshot()));
  }
}

/** A new world over `dataset`. */
export function createWorld(dataset: Dataset, options: WorldOptions = {}): MirrorWorld {
  return new MirrorWorld(dataset, options);
}

let installed: MirrorWorld | undefined;

/** Makes `world` the document world (the page document, at boot). `undefined` removes it. */
export function installDocumentWorld(world: MirrorWorld | undefined): void {
  installed = world;
}

/** The document world, if one is installed. */
export function documentWorld(): MirrorWorld | undefined {
  return installed;
}
