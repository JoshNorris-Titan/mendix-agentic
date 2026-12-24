// SPB-294: the one place that says what became of a commit. Studio Pro's own word isn't enough either way: it can say
// "pushed" of an older commit it rebased, or fail (a window missed, a box) after everything landed. So vc.mjs reads the
// facts at the end and this decides from them. "Committed and pushed" only when all are proven; otherwise which are
// true, which aren't, and which couldn't be told.
const words = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const short = (x) => (x ? x.slice(0, 10) : "missing");

// Did this run make a commit? A new commit is one that neither the server nor the branch had before the step, with this
// message. A rebase gives older unpushed commits new ids but keeps their author, author date and message, so those are
// told apart by these. git(...args) returns its output or null.
//   { is: "yes", sha } | { is: "no" } | { is: "unknown", why }
export function ownCommit(git, { before, had = [], head, message }) {
  const known = [...new Set([...had, before])].filter((x) => x && git("cat-file", "-e", `${x}^{commit}`) != null);
  const read = (tip, not) => {
    const out = git("log", "--no-merges", "--format=%H%x1f%an%x1f%ae%x1f%at%x1f%B%x1e", tip, ...(not.length ? ["--not", ...not] : []));
    return out == null ? null : out.split("\x1e").map((l) => l.trim().split("\x1f")).filter((l) => l.length === 5).map(([sha, an, ae, at, b]) => ({ sha, key: [an, ae, at, words(b)].join("\x1f"), text: words(b) }));
  };
  if (!head || !before || !known.includes(before)) return { is: "unknown", why: "git couldn't be read" };
  if (head === before) return { is: "no" };
  const now = read(head, known), older = read(before, known.filter((x) => x !== before));
  if (!now || !older) return { is: "unknown", why: "git couldn't be read" };
  const was = new Set(older.map((c) => c.key)), fresh = now.filter((c) => !was.has(c.key));
  const mine = fresh.find((c) => c.text === words(message));
  if (mine) return { is: "yes", sha: mine.sha };
  return fresh.length ? { is: "unknown", why: `${short(fresh[0].sha)} is new, but has another message` } : { is: "no" };
}

// f: { head, before, branch, onBranch, made (ownCommit's), left (the step's files still changed, or null), server: { is:
// "has" | "lacks" | "unknown", tip }, windows (names left open, or null when the look failed) }
export const committedHere = (f) => f.made.is === "yes" && f.onBranch && !!f.left && !f.left.length;
export const allProven = (f) => committedHere(f) && f.server.is === "has" && !!f.windows && !f.windows.length;

const list = (a) => `${a.slice(0, 5).join(", ")}${a.length > 5 ? ` and ${a.length - 5} more` : ""}`;
// what git here shows, before the server is asked
export const localText = (f) => `${f.head === f.before ? `${f.branch} is still at ${short(f.before)}` : `HEAD went from ${short(f.before)} to ${short(f.head)}`}${f.onBranch ? "" : `, and isn't on ${f.branch} any more`}; this run's commit: ${f.made.is === "yes" ? short(f.made.sha) : f.made.is === "no" ? "none" : `couldn't be told (${f.made.why})`}; its files still changed on disk: ${!f.left ? "git couldn't say" : f.left.length ? list(f.left) : "none"}`;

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
  if (!f.windows) s.push("Studio Pro's windows couldn't be looked at, so one of the step's may be still open");
  else if (f.windows.length) s.push(`Still open in Studio Pro: ${f.windows.join(", ")}. Josh closes it before the next version-control step`);
  if (!here) s.push("Read git log and git status before anything else, and tell Josh");
  else if (f.server.is === "has") s.push("Nothing is left to push");
  else if (f.server.is === "unknown") s.push(`${save}When the server answers, run vc.mjs push, which says when there is nothing to push`);
  else s.push(notCombined ? "Combine it with vc.mjs pull (which doesn't push), then send it with vc.mjs push" : `${save}${PUSH}`);
  return `${s.join(". ")}`;
}
