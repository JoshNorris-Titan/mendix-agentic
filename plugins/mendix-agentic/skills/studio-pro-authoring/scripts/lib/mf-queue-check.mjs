// mf-build.mjs's check on queued calls (SPB-099): only a microflow that returns Nothing can run on a task queue. A
// queued call to one that returns a value is accepted by the write and reads back, then `mx check` fails with CE7033
// (SPB-053). jobs.mjs queue-use refuses it through the model service (jobs-core.mjs requireReturnsNothing); mf-build
// reads the called microflow over the Studio Pro connection instead, before it writes a payload.

/** Every queued call step in a spec's steps, split branches included: [{ microflow, out }]. */
export function queuedCalls(steps) {
  const out = [];
  (function walk(list) {
    for (const s of list || []) {
      if (s && s.kind === "call" && s.queue) out.push({ microflow: s.microflow, out: s.out });
      if (s && s.kind === "split") { walk(s.then); walk(s.else); }
    }
  })(steps);
  return out;
}

/** A microflow's return type as a connection read gives it, as a bare name ("Void", "Boolean", "Object"), or null when
 * the read has none. 11.17's lisp read: microflowReturnType {$Type: "DataTypes$VoidType"}; a ped_read_document read:
 * microflowReturnType the same way, or returnType as a string (11.15's create shape) or {type} (11.12's). */
export function returnTypeOf(doc) {
  const name = (t) => String(t).replace(/^DataTypes\$|Type$/g, "");
  const m = doc?.microflowReturnType;
  if (m && typeof m === "object" && m.$Type) return name(m.$Type);
  const r = doc?.returnType;
  if (typeof r === "string" && r) return name(r);
  if (r && typeof r === "object") { const t = r.type ?? r.$Type; if (t) return name(t); }
  return null;
}

/** Refuse a spec whose queued calls can't run on a queue. `read(name)` reads a microflow over the connection (throws
 * when it can't). Returns the problems, one line each; empty when every queued call is to a microflow that returns
 * Nothing. Reads each called microflow once. */
export async function queuedCallProblems(spec, read) {
  const calls = queuedCalls(spec.steps);
  const problems = [];
  const rule = "only a microflow that returns Nothing can run on a task queue (Studio Pro: CE7033)";
  for (const c of calls) if (c.out) problems.push(`the queued call to ${c.microflow} has out "${c.out}", but ${rule}, so there is nothing to put in it. Leave out "out".`);
  const seen = new Set();
  for (const c of calls) {
    if (seen.has(c.microflow)) continue;
    seen.add(c.microflow);
    let doc;
    try { doc = await read(c.microflow); }
    catch (e) { problems.push(`${c.microflow} couldn't be read (${String(e.message).split("\n")[0].slice(0, 200)}), so it can't be shown to return Nothing; ${rule}. Create it first, or check the name.`); continue; }
    const t = returnTypeOf(doc);
    if (t === "Void") continue;
    if (!t) problems.push(`${c.microflow}'s return type couldn't be read, so it can't be shown to return Nothing; ${rule}.`);
    else problems.push(`${c.microflow} returns ${/^[AEIOU]/.test(t) ? "an" : "a"} ${t}; ${rule}. Make it return Nothing, or queue a microflow that calls it and returns Nothing.`);
  }
  return problems;
}
