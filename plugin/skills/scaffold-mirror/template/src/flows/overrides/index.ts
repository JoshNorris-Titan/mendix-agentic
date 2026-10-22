/**
 * HAND-WRITTEN FLOW OVERRIDES — the first tier of D7's resolution (../registry.ts): a flow listed
 * here wins over a generated one and over a sample binding.
 *
 * An override is a Flow: `{ name, kind, parameters?, run(args, ctx) }`, synchronous. It reads and
 * writes through `ctx.session` (src/data/object-session.ts), reads a database-style list only through
 * src/data/read-policy.ts → databaseRetrieve, asks the client for things through `ctx.effects`, and
 * calls other flows through `ctx.flows.call`. Declare `parameters` (with each object parameter's
 * entity) so an unmapped parameter is filled from the nearest object in scope, as Mendix fills it.
 *
 * TWO KINDS LIVE HERE, AND THEY GO DIFFERENT PLACES AT GATE 3. Keep them in their own lists: the
 * only thing that tells them apart is which list a file is in and what its header says, and getting
 * it wrong means either a proposal is never built or the model is "fixed" to match a scaffold.
 *
 *   PROPOSALS — the Gate 2 deliverable for a behaviour change. A specification, not a port: there is
 *   no reverse translator for microflows, so Gate 4 re-implements it by hand in Studio Pro, and the
 *   override is deleted once the real flow is generated.
 *
 *   MIRROR INFRASTRUCTURE — a flow the generator REFUSES, standing in so the rest of the mirror can
 *   run. It proposes nothing, the model's own flow is already right, and it is **never ported**. It
 *   stays until the generator can print the real flow. Its header must say what the model's flow
 *   does, what this returns instead, and what the mirror therefore cannot show.
 */
import type { Flow, FlowTable } from "../registry.ts";

/** Gate 3 behaviour proposals: re-implemented in the model at Gate 4, then deleted. App content; starts empty. */
const PROPOSALS: readonly Flow[] = [];

/**
 * Stand-ins for flows the generator refuses (a Java action, a sign-in JavaScript action, a loop it
 * cannot structure). Never ported. A new app usually needs one at once: its sign-in nanoflow calls
 * the SignIn JavaScript action, which the mirror cannot run — see Titan Time's
 * src/flows/overrides/Core.NACT_Login.ts for the worked example (checks the typed credentials
 * against src/data/accounts.ts and runs the role's home target). App content; starts empty.
 */
const MIRROR_INFRASTRUCTURE: readonly Flow[] = [];

const LIST: readonly Flow[] = [...PROPOSALS, ...MIRROR_INFRASTRUCTURE];

export const OVERRIDES: FlowTable = new Map(LIST.map((f) => [f.name, f]));
