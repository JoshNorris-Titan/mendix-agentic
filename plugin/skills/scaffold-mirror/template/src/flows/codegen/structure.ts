/**
 * THE GRAPH → STRUCTURED PROGRAM pass (M5 plan P4 step 2). `src/flows/read.ts` gives a flow as a
 * GRAPH — nodes and sequence flows — and a person edits a PROGRAM, so something has to turn one into
 * the other. This is that something, and it is the hard part of the segment.
 *
 * WHAT IT RELIES ON, measured over the 56-flow closure (test/P4/codegen.test.ts re-measures it, so a
 * model change that breaks the assumption is loud):
 *   - **every body is a DAG**: no sequence flow in the app's closure closes a cycle (0 of 745), so
 *     the only loop is a `LoopedActivity`, which `read.ts` already gives as a nested body;
 *   - a split's outgoing edges each carry exactly ONE case (measured 0 of 6,948 carry more), and the
 *     case — never the document order — says which branch is which (`edgesFrom` is document order).
 *
 * THE ALGORITHM. Walk from the body's start, statement by statement. At a split, find the JOIN — the
 * topologically EARLIEST node at least TWO branches reach — and emit each branch up to it, then
 * continue at the join. "At least two", not "every", because a branch that returns instead of
 * rejoining (the early-return shape; the `(empty)` case of every enumeration split in this app)
 * would otherwise say the branches never meet and the rest would each re-emit the shared tail. No
 * join at all means every branch ends on its own, and they are emitted whole. A loop is one
 * statement whose body is structured the same way.
 *
 * THE SAFETY NET. Afterwards every node reachable from the body's start must have been emitted
 * EXACTLY ONCE. A shape this algorithm would have to duplicate — a branch that both returns early
 * and rejoins, past a join it cannot see — emits a node twice, and that REFUSES the whole flow
 * (`CodegenRefusal`) instead of generating code that runs an activity twice. Nothing is half-built:
 * a refused flow is not generated, is not registered, and stays a binding or a loud stub.
 */
import type { CaseValue, FlowBody, FlowEdge, FlowIR, FlowNode } from "../read.ts";
import { CodegenRefusal } from "./expression.ts";

/** One statement of the structured program: a node, or a construct holding more statements. */
export type Step =
  /** An activity, `end`, `break`, `continue`, `error` or `merge` — emitted in order. */
  | { kind: "node"; node: FlowNode }
  | { kind: "if"; node: FlowNode; condition: FlowNode; then: Step[]; else: Step[] }
  | { kind: "switch"; node: FlowNode; cases: Array<{ value: CaseValue; body: Step[] }> }
  | { kind: "loop"; node: FlowNode; body: Step[] };

/** A body structured, plus what the walk found. */
export interface Structured {
  steps: Step[];
}

/** One level of the graph as a walkable DAG. */
class Body {
  readonly ids: ReadonlySet<string>;
  readonly out: ReadonlyMap<string, FlowEdge[]>;
  /** Position in topological order (smaller = earlier). */
  readonly order: ReadonlyMap<string, number>;
  private readonly reachCache = new Map<string, Set<string>>();

  constructor(body: FlowBody, edges: readonly FlowEdge[], where: string) {
    const ids = new Set(body.nodes.map((n) => n.id));
    this.ids = ids;
    const out = new Map<string, FlowEdge[]>();
    for (const e of edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) continue;
      const list = out.get(e.from) ?? [];
      list.push(e);
      out.set(e.from, list);
    }
    this.out = out;
    // Reverse post-order of a DFS = a topological order; a back edge means a cycle, which this
    // pass does not structure (none exists in the closure) and which therefore refuses.
    const order = new Map<string, number>();
    const state = new Map<string, 0 | 1 | 2>();
    const post: string[] = [];
    const visit = (id: string): void => {
      state.set(id, 1);
      for (const e of out.get(id) ?? []) {
        const s = state.get(e.to);
        if (s === 1) throw new CodegenRefusal(where, `the sequence flows form a cycle (${e.from} → ${e.to}); only a loop activity is structured as a loop`);
        if (s === undefined) visit(e.to);
      }
      state.set(id, 2);
      post.push(id);
    };
    for (const n of body.nodes) if (!state.has(n.id)) visit(n.id);
    post.reverse();
    post.forEach((id, i) => order.set(id, i));
    this.order = order;
  }

  successors(id: string): FlowEdge[] {
    return this.out.get(id) ?? [];
  }

  /** Every node reachable from `id`, `id` included. */
  reach(id: string): Set<string> {
    const cached = this.reachCache.get(id);
    if (cached) return cached;
    const seen = new Set<string>([id]);
    const stack = [id];
    while (stack.length) {
      for (const e of this.successors(stack.pop()!)) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        stack.push(e.to);
      }
    }
    this.reachCache.set(id, seen);
    return seen;
  }

  /**
   * Where a split's branches come back together: the topologically EARLIEST node at least TWO of
   * them reach. Not "every branch", because a branch that returns instead of rejoining (the
   * early-return shape, and the `(empty)` case of every enumeration split in this app) would
   * otherwise say the branches never meet, and the rest would each emit the shared tail again.
   *
   * `stop` is the enclosing construct's own join: a branch can never run past it, so a join that
   * would be later is clamped to it, and branches that reach it with nothing of their own to
   * rejoin at stop there.
   */
  join(targets: readonly string[], stop: string | undefined): string | undefined {
    const seen = new Map<string, number>();
    for (const t of targets) for (const id of this.reach(t)) seen.set(id, (seen.get(id) ?? 0) + 1);
    let best: string | undefined;
    for (const [id, times] of seen) if (times >= 2 && (best === undefined || this.order.get(id)! < this.order.get(best)!)) best = id;
    if (stop !== undefined && targets.some((t) => this.reach(t).has(stop))) {
      if (best === undefined || this.order.get(stop)! < this.order.get(best)!) best = stop;
    }
    return best;
  }
}

/** The one outgoing edge of a node that must have exactly one. */
function only(body: Body, node: FlowNode, where: string): string | undefined {
  const edges = body.successors(node.id);
  if (edges.length === 0) return undefined;
  if (edges.length > 1) throw new CodegenRefusal(where, `a ${node.kind} node has ${edges.length} outgoing sequence flows`);
  return edges[0]!.to;
}

/** The case an outgoing edge carries; a split's branches are told apart by this, never by order. */
function caseOf(edge: FlowEdge, where: string): CaseValue {
  if (edge.cases.length !== 1) throw new CodegenRefusal(where, `a sequence flow out of a split carries ${edge.cases.length} cases, expected 1`);
  return edge.cases[0]!;
}

/** Structures one flow body into statements (see the header). */
export function structureBody(flow: FlowIR, body: FlowBody, where: string, emitted: Map<string, number>): Structured {
  const graph = new Body(body, flow.edges, where);
  const nodeOf = (id: string): FlowNode => {
    const n = flow.nodesById.get(id);
    if (!n) throw new CodegenRefusal(where, `a sequence flow points at ${id}, which is not a node of this flow`);
    return n;
  };

  const walk = (from: string | undefined, stop: string | undefined): Step[] => {
    const steps: Step[] = [];
    let cur = from;
    while (cur !== undefined && cur !== stop) {
      const node = nodeOf(cur);
      emitted.set(cur, (emitted.get(cur) ?? 0) + 1);
      switch (node.kind) {
        case "start":
        case "merge":
          cur = only(graph, node, where);
          break;
        case "annotation":
          cur = only(graph, node, where);
          break;
        case "activity":
          steps.push({ kind: "node", node });
          cur = only(graph, node, where);
          break;
        case "end":
        case "break":
        case "continue":
        case "error":
          steps.push({ kind: "node", node });
          cur = undefined;
          break;
        case "loop": {
          const inner = structureBody(flow, node.body, `${where} loop`, emitted);
          steps.push({ kind: "loop", node, body: inner.steps });
          cur = only(graph, node, where);
          break;
        }
        case "split":
        case "inheritanceSplit": {
          const edges = graph.successors(node.id);
          if (edges.length < 2) throw new CodegenRefusal(where, `a ${node.kind} has ${edges.length} outgoing sequence flows`);
          const branches = edges.map((e) => ({ value: caseOf(e, where), to: e.to }));
          const join = graph.join(branches.map((b) => b.to), stop);
          const isBoolean =
            node.kind === "split" && branches.length === 2 && branches.every((b) => b.value.kind === "value" && (b.value.value === "true" || b.value.value === "false"));
          if (isBoolean) {
            const yes = branches.find((b) => b.value.kind === "value" && b.value.value === "true");
            const no = branches.find((b) => b.value.kind === "value" && b.value.value === "false");
            if (!yes || !no) throw new CodegenRefusal(where, "a boolean split without both a true and a false branch");
            steps.push({ kind: "if", node, condition: node, then: walk(yes.to, join), else: walk(no.to, join) });
          } else {
            steps.push({ kind: "switch", node, cases: branches.map((b) => ({ value: b.value, body: walk(b.to, join) })) });
          }
          cur = join;
          break;
        }
        case "unsupported":
          throw new CodegenRefusal(where, node.reason);
      }
    }
    return steps;
  };

  const steps = walk(body.start, undefined);

  // The safety net: every reachable node emitted exactly once (see the header).
  const reachable = body.start === undefined ? new Set<string>() : graph.reach(body.start);
  for (const id of reachable) {
    const n = flow.nodesById.get(id);
    if (n?.kind === "annotation") continue;
    const times = emitted.get(id) ?? 0;
    if (times !== 1) throw new CodegenRefusal(where, `node ${id} (${n?.kind ?? "?"}) would be emitted ${times} time(s), not once — the graph does not structure`);
  }
  for (const n of body.nodes) {
    if (n.kind === "annotation" || reachable.has(n.id)) continue;
    throw new CodegenRefusal(where, `node ${n.id} (${n.kind}) is not reachable from the body's start`);
  }
  return { steps };
}
