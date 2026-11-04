/**
 * THE OBJECT SESSION — Mendix's object lifecycle over the frozen seed (M5 plan D6, P1 step 1).
 *
 * Two layers over the seed (./store.ts → DataStore, never changed), each an IMMUTABLE map
 * id → frozen object (or `null`: deleted in that layer):
 *
 *   working     uncommitted changes — what `create` / `set` write
 *   committed   what has been committed — what `commit` moves working changes into
 *   seed        fixtures/data/sample.json, as loaded
 *
 * Every change builds new maps and new frozen objects, and bumps `version` — the counter
 * <MirrorRuntime> subscribes to (useSyncExternalStore). Reading goes through two ObjectViews:
 *
 *   working()    working over committed over the seed — widgets and in-memory reads: the object in
 *                scope, association steps from it, `$currentObject`, a page parameter
 *   committed()  committed over the seed — DATABASE-STYLE reads, through ONE seam:
 *                ./read-policy.ts → databaseRetrieve (Pages$DatabaseSource, XPath list sources, and
 *                later a flow's Retrieve from database). A running microflow's own commits are in
 *                the committed layer at once, so it sees them, as D6 says it must.
 *
 * The operations, and where the mirror follows Mendix rather than a naive store:
 *   create(entity, values)   a new object in working, `$new: true`, id `new:<entity>:<n>`; each
 *                            AutoNumber gets the highest number the session can see + 1
 *   set(id, member, value)   an attribute (typed: string, Big, Date, boolean, undefined = empty) or an
 *                            association (an id, ids, objects, or null) on the object's working copy;
 *                            checked against the domain model like a sample object. Setting a member
 *                            clears its validation message, as the client does. A write that changes
 *                            nothing is not a change (no new version).
 *   setValidation(id, a, m)  validation feedback on the working copy (`$validation[a]`, which an input
 *                            renders as its invalid state); `undefined` clears it
 *   commit(ids?)             working → committed (all when no ids); a committed object is no longer new
 *   rollback(ids?)           drops working changes (all when no ids); a rolled-back NEW object is gone
 *   delete(id)               IMMEDIATE, in both layers — a Mendix delete removes the object from the
 *                            database at once; it is not an uncommitted change. References to it are
 *                            cleared (the database drops the association rows)
 *   savepoint() / restore()  both layers' pointers; restore puts them back (a failing microflow —
 *                            src/flows/registry.ts). Two pointers, so a savepoint costs nothing
 *
 * PERSISTENCE: `snapshot()` is the committed layer as plain JSON, and a session can start from one
 * (./world.ts mirrors it to sessionStorage, so a dev-server reload keeps what was committed — never
 * uncommitted changes, which a reload loses in the app too). A snapshot records the seed's
 * fingerprint and is refused for another seed.
 */
import Big from "big.js";
import { UnresolvedError, type Value } from "../expr/evaluate.ts";
import type { DomainModel } from "./domain.ts";
import { checkedObject, DataStore, isMirrorObject, ObjectView, rawValue, type MirrorObject, type RawObject } from "./store.ts";

/** One layer: id → the object as the layer has it, or null (deleted in the layer). Never mutated. */
export type Layer = ReadonlyMap<string, MirrorObject | null>;

/** A savepoint: the two layers as they were. */
export interface Savepoint {
  readonly committed: Layer;
  readonly working: Layer;
}

/** The committed layer as plain JSON (sessionStorage). */
export interface SessionSnapshot {
  readonly schema: 1;
  /** The seed's fingerprint (seedFingerprint): a snapshot of another seed is refused. */
  readonly seed: string;
  /** The counter behind `new:<entity>:<n>` ids, so an id is never reused. */
  readonly created: number;
  readonly committed: ReadonlyArray<readonly [string, RawObject | null]>;
}

/** A member value `set` accepts: a typed attribute value, or an association's target(s). */
export type MemberValue = Value | null | string | readonly string[] | MirrorObject | readonly MirrorObject[];

const EMPTY: Layer = new Map();

/** A cheap, stable fingerprint of a seed's objects (FNV-1a over their JSON). */
export function seedFingerprint(seed: DataStore): string {
  const json = JSON.stringify(seed.objects());
  let h = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, "0")}:${json.length}`;
}

/** The seed with layers laid over it, bottom first — a frozen view of one version. */
class LayeredView extends ObjectView {
  private readonly allCache = new Map<string, MirrorObject[]>();
  private readonly seed: DataStore;
  private readonly layers: readonly Layer[];

  constructor(seed: DataStore, layers: readonly Layer[]) {
    super(seed.domain, seed.clock);
    this.seed = seed;
    this.layers = layers;
  }

  get(id: string): MirrorObject | undefined {
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const layer = this.layers[i]!;
      if (layer.has(id)) return layer.get(id) ?? undefined;
    }
    return this.seed.get(id);
  }

  /** The seed's order, each object as the layers have it; objects the seed does not have after, in the order they were first written. */
  all(entity: string): MirrorObject[] {
    const cached = this.allCache.get(entity);
    if (cached) return cached;
    const out: MirrorObject[] = [];
    for (const o of this.seed.all(entity)) {
      const cur = this.get(o.$id);
      if (cur) out.push(cur);
    }
    const seen = new Set<string>();
    for (const layer of this.layers) {
      for (const [id, o] of layer) {
        if (!o || seen.has(id) || this.seed.get(id) || !this.domain.isA(o.$entity, entity)) continue;
        seen.add(id);
        const cur = this.get(id);
        if (cur) out.push(cur);
      }
    }
    this.allCache.set(entity, out);
    return out;
  }
}

/** A write while the session is read-only — a data source changing data while the page renders. */
export class SessionReadOnlyError extends UnresolvedError {
  constructor(operation: string) {
    super(`${operation} while the page renders: a data source may not change data (a flow that creates its result object needs the seeding of M5 plan R1)`);
    this.name = "SessionReadOnlyError";
  }
}

export class ObjectSession {
  readonly seed: DataStore;
  readonly domain: DomainModel;
  private committedLayer: Layer = EMPTY;
  private workingLayer: Layer = EMPTY;
  private created = 0;
  private current = 0;
  private frozen = 0;
  private deferred = 0;
  private pending = false;
  private external = 0;
  private views: { version: number; committed: ObjectView; working: ObjectView } | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(seed: DataStore, snapshot?: SessionSnapshot) {
    this.seed = seed;
    this.domain = seed.domain;
    if (snapshot) this.load(snapshot);
  }

  // ------------------------------------------------------------------------------ versions

  /** The version counter: bumped by every change (useSyncExternalStore's snapshot). */
  version = (): number => this.current;

  /** Called after every change, synchronously (a controlled input must see its value in the same event). */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * The version counter of changes made OUTSIDE a data source's run — a click, typing, a reset.
   * `src/data/world.ts` re-runs a data-source flow only when this moves, which is plan R1's "run the
   * data-source flows once and then freeze": a `DS_` microflow that creates its own result object
   * (a `Shop.DS_Basket_Totals` that creates a `Shop.BasketTotals` helper) would otherwise create another on every
   * render and never settle.
   */
  externalVersion = (): number => this.external;

  private bump(): void {
    this.current++;
    if (this.deferred > 0) {
      this.pending = true;
      return;
    }
    this.external++;
    for (const l of [...this.listeners]) l();
  }

  /**
   * Runs `fn` with changes ALLOWED but the notification DEFERRED to a microtask (M5 P4, plan R1).
   * A data-source flow runs while React renders, and several of the app's `DS_` microflows write —
   * a `Shop.DS_Order_Current` that fills its `Shop.OrderSearch` helper's dates and creates the
   * customer's open order when there is none. Telling the subscribers synchronously would re-render from inside a render; deferring it
   * makes the write a normal store change that React picks up on the next pass, and the second pass
   * writes the same values, changes nothing (see `set`) and settles. `src/data/world.ts` bounds the
   * passes, so a flow that never settles is a loud marker rather than a render loop.
   */
  duringRender<T>(fn: () => T): T {
    this.deferred++;
    try {
      return fn();
    } finally {
      this.deferred--;
      if (this.deferred === 0 && this.pending) {
        this.pending = false;
        queueMicrotask(() => {
          for (const l of [...this.listeners]) l();
        });
      }
    }
  }

  /**
   * Runs `fn` with every change refused (SessionReadOnlyError) — src/data/runtime.ts runs a data
   * source's flow this way: it runs while React renders, and a change would re-render the page
   * from inside its own render.
   */
  readOnly<T>(fn: () => T): T {
    this.frozen++;
    try {
      return fn();
    } finally {
      this.frozen--;
    }
  }

  private writable(operation: string): void {
    if (this.frozen > 0) throw new SessionReadOnlyError(operation);
  }

  private viewsNow(): { committed: ObjectView; working: ObjectView } {
    if (!this.views || this.views.version !== this.current) {
      this.views = {
        version: this.current,
        committed: new LayeredView(this.seed, [this.committedLayer]),
        working: new LayeredView(this.seed, [this.committedLayer, this.workingLayer]),
      };
    }
    return this.views;
  }

  /** Working over committed over the seed: what widgets and in-memory reads see. */
  working(): ObjectView {
    return this.viewsNow().working;
  }

  /** Committed over the seed: what database-style reads see (only through ./read-policy.ts). */
  committed(): ObjectView {
    return this.viewsNow().committed;
  }

  // ------------------------------------------------------------------------------ changes

  /** A new object of `entity` in the working layer (not committed: `$new`). `values`: member → value, as `set` takes them. */
  create(entity: string, values: Readonly<Record<string, MemberValue>> = {}): MirrorObject {
    this.writable(`create ${entity}`);
    if (!this.domain.entity(entity)) throw new Error(`create: unknown entity ${entity}`);
    const id = `new:${entity}:${++this.created}`;
    let obj = checkedObject(this.domain, { $id: id, $entity: entity, $new: true }, `session object ${id}`);
    // An AutoNumber takes the next number of its entity's sequence when the object is created. The
    // mirror has no sequence, so it is one more than the highest the session can see of the entity
    // that declares the attribute (a specialization shares its generalization's sequence). Objects
    // the session cannot see may already hold that number: the mirror does not reproduce the gap.
    for (const owner of this.domain.lineage(entity)) {
      for (const info of this.domain.entity(owner)?.attributes.values() ?? []) {
        if (info.kind !== "AutoNumber") continue;
        const seen = this.working()
          .all(owner)
          .map((o) => Number(o[info.name] ?? 0))
          .filter((n) => Number.isFinite(n));
        obj = this.withMember(obj, info.name, String(Math.max(0, ...seen) + 1));
      }
    }
    for (const [member, value] of Object.entries(values)) obj = this.withMember(obj, member, value);
    this.workingLayer = new Map(this.workingLayer).set(id, obj);
    this.bump();
    return obj;
  }

  /** Sets one attribute or association on the object's working copy (see the header). Returns the new working object. */
  set(id: string, member: string, value: MemberValue): MirrorObject {
    const current = this.working().require(id, `set ${member}`);
    const next = this.withMember(current, member, value);
    // A write that changes nothing is not a change — so it is allowed even while the session is
    // read-only. A generated data-source flow re-runs on every render and writes the same values
    // the run before it wrote; that must not be an error (M5 P4, R1).
    if (next === current) return current;
    this.writable(`set ${id}.${member}`);
    this.workingLayer = new Map(this.workingLayer).set(id, next);
    this.bump();
    return next;
  }

  /** Validation feedback for one attribute of the object (undefined clears it). */
  setValidation(id: string, attribute: string, message: string | undefined): void {
    const current = this.working().require(id, `validation of ${attribute}`);
    const next = withValidation(current, attribute, message);
    if (next === current) return;
    this.writable(`validation feedback on ${id}.${attribute}`);
    this.workingLayer = new Map(this.workingLayer).set(id, next);
    this.bump();
  }

  /** Deletes the object at once, in both layers, and clears every reference to it (see the header). */
  delete(id: string): void {
    this.writable(`delete ${id}`);
    this.working().require(id, "delete");
    const inCommitted = this.committed().get(id) !== undefined;
    const committed = new Map(this.committedLayer);
    const working = new Map(this.workingLayer);
    working.delete(id);
    if (inCommitted) committed.set(id, null);
    // The database drops the association rows: every object still pointing at it loses the reference.
    const cleanIn = (view: ObjectView, target: Map<string, MirrorObject | null>, candidates: Iterable<MirrorObject>) => {
      for (const o of candidates) {
        if (o.$id === id) continue;
        const cleaned = withoutReference(o, id);
        if (cleaned !== o && view.get(o.$id) === o) target.set(o.$id, cleaned);
      }
    };
    const committedView = this.committed();
    cleanIn(committedView, committed, [...this.seed.objects(), ...[...this.committedLayer.values()].filter(isMirrorObject)].map((o) => committedView.get(o.$id)).filter(isMirrorObject));
    cleanIn(this.working(), working, [...this.workingLayer.values()].filter(isMirrorObject));
    this.committedLayer = committed;
    this.workingLayer = working;
    this.bump();
  }

  /** Moves working changes into the committed layer: `ids`, or every one. A committed object is no longer new. */
  commit(ids?: string | readonly string[]): void {
    const list = this.idsOf(ids);
    if (list.length === 0) return;
    this.writable("commit");
    const committed = new Map(this.committedLayer);
    const working = new Map(this.workingLayer);
    for (const id of list) {
      const o = working.get(id);
      working.delete(id);
      if (o === undefined) continue;
      committed.set(id, o === null ? null : withoutNew(o));
    }
    this.committedLayer = committed;
    this.workingLayer = working;
    this.bump();
  }

  /** Drops working changes: `ids`, or every one. A rolled-back new object is gone. */
  rollback(ids?: string | readonly string[]): void {
    const list = this.idsOf(ids);
    if (list.length === 0) return;
    this.writable("rollback");
    const working = new Map(this.workingLayer);
    for (const id of list) working.delete(id);
    this.workingLayer = working;
    this.bump();
  }

  /** Both layers, as they are now. */
  savepoint(): Savepoint {
    return { committed: this.committedLayer, working: this.workingLayer };
  }

  /** Puts both layers back as they were at `sp` (a new version). */
  restore(sp: Savepoint): void {
    if (sp.committed === this.committedLayer && sp.working === this.workingLayer) return;
    this.writable("restore");
    this.committedLayer = sp.committed;
    this.workingLayer = sp.working;
    this.bump();
  }

  /** Drops everything: the seed as loaded (what the shell's reset does, through ./world.ts). */
  clear(): void {
    if (this.committedLayer.size === 0 && this.workingLayer.size === 0) return;
    this.writable("clear");
    this.committedLayer = EMPTY;
    this.workingLayer = EMPTY;
    this.bump();
  }

  /** The ids with an uncommitted change, and the ids the committed layer holds (changed since the seed). */
  changes(): { uncommitted: string[]; committed: string[] } {
    return { uncommitted: [...this.workingLayer.keys()], committed: [...this.committedLayer.keys()] };
  }

  // ------------------------------------------------------------------------------ persistence

  /** The committed layer as plain JSON (see the header). */
  snapshot(): SessionSnapshot {
    return {
      schema: 1,
      seed: seedFingerprint(this.seed),
      created: this.created,
      committed: [...this.committedLayer].map(([id, o]) => [id, o === null ? null : ({ ...o } as RawObject)] as const),
    };
  }

  private load(s: SessionSnapshot): void {
    if (s.schema !== 1) throw new Error(`session snapshot: schema ${String(s.schema)}, expected 1`);
    const fp = seedFingerprint(this.seed);
    if (s.seed !== fp) throw new Error(`session snapshot: made over another seed (${s.seed}, this one is ${fp})`);
    const committed = new Map<string, MirrorObject | null>();
    for (const [id, raw] of s.committed) committed.set(id, raw === null ? null : checkedObject(this.domain, { ...raw, $id: id }, `session object ${id}`));
    this.committedLayer = committed;
    this.created = s.created;
  }

  // ------------------------------------------------------------------------------ helpers

  private idsOf(ids: string | readonly string[] | undefined): string[] {
    if (ids === undefined) return [...this.workingLayer.keys()];
    return (typeof ids === "string" ? [ids] : [...ids]).filter((id) => this.workingLayer.has(id));
  }

  /** `obj` with one member set (checked), its validation for that member cleared; `obj` itself when nothing changes. */
  private withMember(obj: MirrorObject, member: string, value: MemberValue): MirrorObject {
    const where = `${obj.$id}.${member}`;
    if (member.includes(".")) {
      const raw = this.referenceRaw(obj, member, value, where);
      if (sameReference(obj[member], raw)) return obj;
      // A changed reference clears its own validation message, as an attribute does and as the client does.
      return withValidation(checkedObject(this.domain, { ...(obj as RawObject), [member]: raw }, `session object ${obj.$id}`), member, undefined);
    }
    const info = this.domain.attribute(obj.$entity, member);
    if (!info) throw new Error(`${where}: ${obj.$entity} has no attribute ${member}`);
    const raw = rawValue(info, value, where);
    const after = checkedObject(this.domain, { ...(obj as RawObject), [member]: raw }, `session object ${obj.$id}`);
    // Reading a member depends only on the object and the domain model, so any view reads it.
    const unchanged = sameValue(this.seed.value(obj, member), this.seed.value(after, member));
    return withValidation(unchanged ? obj : after, member, undefined);
  }

  /** The raw form of an association value (an id, ids or null), checked against the domain model and the working view. */
  private referenceRaw(obj: MirrorObject, member: string, value: MemberValue, where: string): string | string[] | null {
    const a = this.domain.association(member);
    if (!a) throw new Error(`${where}: unknown association ${member}`);
    const fromSide = a.builtin || this.domain.isA(obj.$entity, a.from);
    const toSide = a.owner === "Both" && this.domain.isA(obj.$entity, a.to);
    if (!fromSide && !toSide) throw new Error(`${where}: ${obj.$entity} does not own ${member} (owner: ${a.from})`);
    const targetEntity = fromSide ? a.to : a.from;
    const list = value === undefined || value === null ? [] : Array.isArray(value) ? (value as ReadonlyArray<string | MirrorObject>) : [value as string | MirrorObject];
    const ids = list.map((v) => {
      const id = typeof v === "string" ? v : isMirrorObject(v) ? v.$id : undefined;
      if (id === undefined) throw new Error(`${where}: ${JSON.stringify(v)} is not an object or an id`);
      const target = this.working().require(id, where);
      if (!this.domain.isA(target.$entity, targetEntity)) throw new Error(`${where}: ${id} is a ${target.$entity}, not a ${targetEntity}`);
      return id;
    });
    if (a.type === "ReferenceSet") return ids;
    if (ids.length > 1) throw new Error(`${where}: a Reference holds one object, not ${ids.length}`);
    return ids[0] ?? null;
  }
}

function sameValue(a: Value, b: Value): boolean {
  if (a instanceof Big && b instanceof Big) return a.eq(b);
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

function sameReference(a: unknown, b: string | string[] | null): boolean {
  const ids = (x: unknown) => (x === undefined || x === null ? [] : Array.isArray(x) ? (x as string[]) : [x as string]);
  const x = ids(a);
  const y = ids(b);
  return x.length === y.length && x.every((id, i) => id === y[i]);
}

function withValidation(obj: MirrorObject, attribute: string, message: string | undefined): MirrorObject {
  const current = obj.$validation ?? {};
  if (current[attribute] === message || (message === undefined && !(attribute in current))) return obj;
  const next: Record<string, string> = { ...current };
  if (message === undefined) delete next[attribute];
  else next[attribute] = message;
  const { $validation: _drop, ...rest } = obj;
  return Object.freeze(Object.keys(next).length ? { ...rest, $validation: Object.freeze(next) } : rest) as MirrorObject;
}

function withoutNew(obj: MirrorObject): MirrorObject {
  if (!obj.$new) return obj;
  const { $new: _drop, ...rest } = obj;
  return Object.freeze(rest) as MirrorObject;
}

/** `obj` with `id` taken out of every association it stores; `obj` itself when it holds none. */
function withoutReference(obj: MirrorObject, id: string): MirrorObject {
  let changed = false;
  const next: Record<string, unknown> = { ...obj };
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith("$") || !k.includes(".")) continue;
    if (v === id) {
      next[k] = null;
      changed = true;
    } else if (Array.isArray(v) && v.includes(id)) {
      next[k] = v.filter((x) => x !== id);
      changed = true;
    }
  }
  return changed ? (Object.freeze(next) as MirrorObject) : obj;
}
