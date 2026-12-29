import { createHash } from "node:crypto";

// SPB-294: the one place that says what became of a commit. Studio Pro's own word isn't enough either way: it can say
// "pushed" of an older commit it rebased, or fail (a window missed, a box) after everything landed. So vc.mjs reads the
// facts at the end and this decides from them. "Committed and pushed" only when all are proven; otherwise which are
// true, which aren't, and which couldn't be told.
const words = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const short = (x) => (x ? x.slice(0, 10) : "missing");

// Did this run make a commit? This run's is one HEAD reaches that neither HEAD nor the server reached before the step
// (merges too: a commit made while a merge is open), whose message begins with this run's (a hook may add to it), and
// that isn't an older commit rebased. A rebase gives an older unpushed commit a new id and another parent, and keeps its
// author, author date, message and change; an amend keeps the parent. git(...args) returns its output or null.
//   { is: "yes", sha } | { is: "no" } | { is: "unknown", why }
export function ownCommit(git, { before, had = [], head, message }) {
  const known = [...new Set([...had, before])].filter((x) => x && git("cat-file", "-e", `${x}^{commit}`) != null);
  const read = (tip, not) => {
    const out = git("log", "--encoding=UTF-8", "--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%B%x1e", tip, ...(not.length ? ["--not", ...not] : []));
    return out == null ? null : out.split("\x1e").map((l) => l.trim().split("\x1f")).filter((l) => l.length === 6).map(([sha, parents, an, ae, at, b]) => ({ sha, parents, key: [an, ae, at, words(b)].join("\x1f"), text: words(b) }));
  };
  // what a commit changes, without where: the ids of whole files and the line numbers move with a rebase
  const change = (sha) => { const d = git("diff-tree", "-p", "--binary", "--no-commit-id", sha); return d == null ? null : createHash("sha256").update(d.split("\n").filter((l) => !/^(index |@@ )/.test(l)).join("\n")).digest("hex"); };
  if (!head || !before || !known.includes(before)) return { is: "unknown", why: "git couldn't be read" };
  if (head === before) return { is: "no" };
  const now = read(head, known), older = read(before, known.filter((x) => x !== before));
  if (!now || !older) return { is: "unknown", why: "git couldn't be read" };
  // "copy": an older commit rebased; "maybe": its author, date and message, but another change
  const kind = (c) => {
    const o = older.filter((x) => x.key === c.key);
    if (!o.length || o.some((x) => x.parents === c.parents)) return "new";
    const d = change(c.sha);
    return d != null && o.some((x) => change(x.sha) === d) ? "copy" : "maybe";
  };
  const fresh = now.map((c) => ({ ...c, kind: kind(c) })).filter((c) => c.kind !== "copy"), asked = words(message);
  const mine = fresh.filter((c) => c.kind === "new" && c.text.startsWith(asked)).sort((a, b) => (b.text === asked) - (a.text === asked))[0];
  if (mine) return { is: "yes", sha: mine.sha };
  const maybe = fresh.find((c) => c.kind === "maybe");
  if (maybe) return { is: "unknown", why: `${short(maybe.sha)} may be an older commit rebased` };
  return fresh.length ? { is: "unknown", why: `${short(fresh[0].sha)} is new, but has another message` } : { is: "no" };
}

// f: { head, before, branch, onBranch, made (ownCommit's), left (the step's files still changed
// and not in its commit, or null), again (those in its commit and changed since), server: { is:
// "has" | "lacks" | "unknown", tip }, windows (names the step left
// open; [] when none, or none could be seen), look ("" or what couldn't be seen of them) }
export const committedHere = (f) => f.made.is === "yes" && f.onBranch && !!f.left && !f.left.length;
export const allProven = (f) => committedHere(f) && f.server.is === "has" && !f.windows.length;

const list = (a) => `${a.slice(0, 5).join(", ")}${a.length > 5 ? ` and ${a.length - 5} more` : ""}`;
// true, and no reason to stop: said after the rest
export const notes = (f) => [f.again?.length ? `Changed again since the commit: ${list(f.again)}` : "", f.look ?? ""].filter(Boolean).join(". ");
// what git here shows, before the server is asked
export const localText = (f) => `${f.head === f.before ? `${f.branch} is still at ${short(f.before)}` : `HEAD went from ${short(f.before)} to ${short(f.head)}`}${f.onBranch ? "" : `, and isn't on ${f.branch} any more`}; this run's commit: ${f.made.is === "yes" ? short(f.made.sha) : f.made.is === "no" ? "none" : `couldn't be told (${f.made.why})`}; its files still changed on disk: ${!f.left ? "git couldn't say" : f.left.length ? list(f.left) : "none"}${f.again?.length ? ` (changed again since it: ${list(f.again)})` : ""}`;

const PUSH = "Push it (vc.mjs push); if the server is ahead, pull first (vc.mjs pull, which combines without pushing), then push";
// Everything but success: the facts, one sentence each, then what to run. save: the save command's sentence, or "".
export function outcomeText(f, { notCombined = false, save = "" } = {}) {
  const s = [], here = committedHere(f), lacks = f.server.is === "lacks";
  if (f.made.is === "yes") s.push(`${here ? "Your changes ARE" : "A commit with this message IS"} committed locally (${short(f.made.sha)})${lacks ? " but not pushed" : ""}${here ? ": never commit them again" : ""}`);
  else if (f.made.is === "no") s.push(f.head === f.before ? `Git shows no new commit: ${f.branch} is still at ${short(f.before)}` : `This run made no commit: HEAD went from ${short(f.before)} to ${short(f.head)} with only commits that were here or on the server before`);
  else s.push(`Whether this run made a commit couldn't be told (${f.made.why}): HEAD went from ${short(f.before)} to ${short(f.head)}`);
  if (!f.onBranch) s.push(`HEAD isn't on ${f.branch} any more (detached, or on another branch)`);
  if (!f.left) s.push("Git couldn't say what is still changed on disk");
  else if (f.left.length) s.push(`Still changed on disk, so not committed: ${list(f.left)}`);
  if (f.server.is === "has") s.push(`The server has ${short(f.head)}`);
  else if (f.server.is === "unknown") s.push("Whether it reached the server couldn't be told (it couldn't be asked)");
  else if (f.made.is !== "yes" && f.head !== f.before) s.push(`The server doesn't have ${short(f.head)}`);
  if (notes(f)) s.push(notes(f));
  if (f.windows.length) s.push(`Still open in Studio Pro: ${f.windows.join(", ")}. Josh closes it before the next version-control step`);
  if (!here) s.push("Read git log and git status before anything else, and tell Josh");
  else if (f.server.is === "has") s.push("Nothing is left to push");
  else if (f.server.is === "unknown") s.push(`${save}When the server answers, run vc.mjs push, which says when there is nothing to push`);
  else s.push(notCombined ? "Combine it with vc.mjs pull (which doesn't push), then send it with vc.mjs push" : `${save}${PUSH}`);
  return `${s.join(". ")}`;
}
