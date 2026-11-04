/**
 * THE DATABASE-READ POLICY — the ONE seam every database-style read goes through (M5 plan D6;
 * P1 step 0 decides which policy is right). Callers: src/data/runtime.ts for Pages$DatabaseSource
 * and CustomWidgets$CustomWidgetXPathSource (a list's XPath constraint and a Data grid 2 / Gallery
 * filter), and — from P4 — a generated flow's *Retrieve from database*. Nothing else may read the
 * committed layer for a list.
 *
 * SETTLED 2026-09-15, against the running app (cloud dev, MxAdmin, one `Shop.Product` changed in
 * memory and never committed; the probe rolled it back and committed nothing):
 *
 *   A. retrieve by guid          → the SAME client instance, showing the UNCOMMITTED value
 *   B. xpath [Name = <original>] → still matches (the DB never saw the change), and the object it
 *                                  hands back reads the UNCOMMITTED value
 *   C. xpath [Name = <new value>]→ 0 rows
 *   D. a new, never-committed object → absent from //Shop.Product (32 rows before and after)
 *
 * So membership and constraints are evaluated on the database, while the objects returned are the
 * client's own — dirty values included. D6 as written ("database-style reads see committed only")
 * is right about membership and wrong about values; the policy in force is therefore
 * "membership-committed-values-working". Re-run: scratchpad p1-step0-probe.mts.
 *
 * Two policies, each unit-tested (test/P1/read-policy.test.ts):
 *
 *   "committed"  (D6 as written — NOT what the app does; kept for the contrast, and for a
 *                 server-side *Retrieve from database*, which P4 may find behaves this way)
 *       Membership, constraints, sort order AND the values shown all come from the committed layer
 *       (plus whatever the running microflow has committed itself, which is in that layer at once).
 *       An uncommitted change never appears in a database-sourced list: not a new object, not a
 *       changed value. Consequence: an input INSIDE a database-sourced list item shows the committed
 *       value, even right after typing into it (the write goes to the working layer).
 *
 *   "membership-committed-values-working"  (IN FORCE — measured, see above)
 *       What the client does: which objects are listed, the
 *       constraint and the sort are evaluated on the committed (database) values; the objects the
 *       list shows are their WORKING versions — a changed-uncommitted object the client holds shows
 *       its changed values. A new (never committed) object is still not listed.
 *
 * TO SWITCH: change DATABASE_READ_POLICY below — one line, nothing else moves. A world can also be
 * given a policy (src/data/world.ts → WorldOptions.databaseReadPolicy): every runtime over it reads
 * that way — how the tests run a page under each policy.
 */
import type { MirrorObject, ObjectView } from "./store.ts";

export type DatabaseReadPolicy = "committed" | "membership-committed-values-working";

export const DATABASE_READ_POLICIES: readonly DatabaseReadPolicy[] = ["committed", "membership-committed-values-working"];

/** The policy in force — settled by measurement against the running app (see the header). */
export const DATABASE_READ_POLICY: DatabaseReadPolicy = "membership-committed-values-working";

/** The two views a database-style read may use (an ObjectSession has both). */
export interface SessionViews {
  committed(): ObjectView;
  working(): ObjectView;
}

export interface DatabaseRetrieve {
  /** The entity (its specializations included). */
  entity: string;
  /** The constraint — an XPath constraint and/or a widget filter — evaluated on the view it is given. */
  where?: (object: MirrorObject, view: ObjectView) => boolean;
  /** The sort order, evaluated on the view it is given; returns a new array. */
  sort?: (objects: readonly MirrorObject[], view: ObjectView) => MirrorObject[];
}

/**
 * A database-style read under `policy`. Membership, the constraint and the order always come from
 * the committed view; the policy decides only which version of each listed object is returned —
 * and so which values every widget inside the list shows.
 */
export function databaseRetrieve(views: SessionViews, retrieve: DatabaseRetrieve, policy: DatabaseReadPolicy = DATABASE_READ_POLICY): MirrorObject[] {
  const committed = views.committed();
  let list = committed.all(retrieve.entity);
  if (retrieve.where) list = list.filter((o) => retrieve.where!(o, committed));
  if (retrieve.sort) list = retrieve.sort(list, committed);
  switch (policy) {
    case "committed":
      return list;
    case "membership-committed-values-working": {
      const working = views.working();
      // A delete is immediate in both layers (./object-session.ts), so every member is in working too.
      return list.map((o) => working.get(o.$id)).filter((o): o is MirrorObject => o !== undefined);
    }
  }
}
