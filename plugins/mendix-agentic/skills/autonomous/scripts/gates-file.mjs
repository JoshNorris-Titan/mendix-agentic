// The ticket's gate results file (<state>/tickets/<id>-gates.json): what gate-result.mjs writes and commit.mjs and
// merge.mjs read. Since the six gates (SPB-265/267, 2026-11-13) Gate 4 is the review and Gate 5 the proof; before,
// they were "5" and "6". A file carries `version` so one from before can never pass: its "5" (the old review) would
// otherwise stand in for the new Gate 5.
export const GATES_VERSION = 2;
export const GATES = ["4", "5"];

// Why the results don't let the ticket be committed or merged: [] when Gates 4 and 5 are both green in a current file.
export function notGreen(gates) {
  const g = gates || {};
  if (g.version !== GATES_VERSION) {
    return [`the gate results are from before the six gates (no version ${GATES_VERSION} marker in the results file): record Gates 4 and 5 again`];
  }
  return GATES.filter((k) => g[k] !== "green").map((k) => `Gate ${k}: ${g[k] ?? "no result recorded"}`);
}
