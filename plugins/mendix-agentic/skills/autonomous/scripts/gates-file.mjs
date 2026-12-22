// The ticket's results file (<state>/tickets/<id>-gates.json): what gate-result.mjs writes and commit.mjs and
// merge.mjs read. Its keys are the roles that must be green before a commit: the Code Reviewer and the QA Tester.
// Version 3 (suite 3.0.0). Before, the keys were numbers: "4" and "5" at version 2, and "5" and "6" with no version
// before that. An older file never passes: its results are asked for again, never read as another role's.
export const GATES_VERSION = 3;
export const GATES = ["code-reviewer", "qa-tester"];
export const GATE_NAMES = { "code-reviewer": "Code Reviewer", "qa-tester": "QA Tester" };

// Why the results don't let the ticket be committed or merged: [] when both are green in a current file.
export function notGreen(gates) {
  const g = gates || {};
  if (g.version !== GATES_VERSION) {
    return [`the results are from before the named roles (no version ${GATES_VERSION} marker in the results file): record the Code Reviewer and the QA Tester again`];
  }
  return GATES.filter((k) => g[k] !== "green").map((k) => `${GATE_NAMES[k]}: ${g[k] ?? "no result recorded"}`);
}
