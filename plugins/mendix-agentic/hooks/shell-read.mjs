// Reading a Bash (Git Bash) or Windows PowerShell 5.1 command the way the shell does (SPB-147; written for the git
// guard, removed in SPB-283; guard-exec.mjs is the one that reads commands with it now).
// One scanner finds where statements end and what is quoted, so the guard never disagrees with the shell about
// which text is a command: quotes (also across lines), $( ) and backticks inside double quotes, ${ }, bash $'…',
// $(( )) arithmetic, here-documents (any delimiter spelling, also inside $( )), PowerShell here-strings, comments
// (only where a word starts), line continuations (never inside a comment), and { } blocks.
//
// splitStatements(cmd, powershell) returns the statements in order, with markers between them:
//   OPEN / CLOSE   a { } block starts / ends (a function body, script block, if or loop body)
//   JOIN + sep     the statements either side are joined by && || & | (they may not run, or run in a subshell)
//   BODY + text    one line of a here-document fed to the statement before it
// subCommands(stmt, powershell) returns the text inside every $( ), ( ) and backtick span that the shell runs.

export const OPEN = "\u0000{", CLOSE = "\u0000}", JOIN = "\u0000?", BODY = "\u0000B", XBODY = "\u0000X";

export function skipSingle(s, i, ps) {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] !== "'") continue;
    if (ps && s[j + 1] === "'") { j++; continue; } // '' inside PowerShell single quotes is one '
    return j + 1;
  }
  return -1;
}

// bash $'…' at i (s[i] === "$")
export function skipAnsi(s, i) {
  for (let j = i + 2; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }
    if (s[j] === "'") return j + 1;
  }
  return -1;
}

export function skipBacktick(s, i) {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }
    if (s[j] === "`") return j + 1;
  }
  return -1;
}

export function skipDouble(s, i, ps) {
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (!ps && c === "\\") { j++; continue; }
    if (ps && c === "`") { j++; continue; }
    if (c === "$" && s[j + 1] === "(") { const e = skipSubst(s, j + 1, ps); if (e < 0) return -1; j = e - 1; continue; }
    if (!ps && c === "$" && s[j + 1] === "{") { const e = skipParam(s, j + 1, ps); if (e < 0) return -1; j = e - 1; continue; }
    if (!ps && c === "`") { const e = skipBacktick(s, j); if (e < 0) return -1; j = e - 1; continue; }
    if (c === '"') {
      if (ps && s[j + 1] === '"') { j++; continue; } // "" inside PowerShell double quotes is one "
      return j + 1;
    }
  }
  return -1;
}

// ${ … } at i (s[i] === "{"), with nested quotes, $( ) and braces
export function skipParam(s, i, ps) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (!ps && c === "\\") { j++; continue; }
    if (c === "'" && !ps) { const e = skipSingle(s, j, ps); if (e < 0) return -1; j = e - 1; continue; }
    if (c === '"') { const e = skipDouble(s, j, ps); if (e < 0) return -1; j = e - 1; continue; }
    if (c === "$" && s[j + 1] === "(") { const e = skipSubst(s, j + 1, ps); if (e < 0) return -1; j = e - 1; continue; }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return j + 1;
  }
  return -1;
}

// a ( at i that opens $( ), $(( )), a ( ) group or a PowerShell sub-expression: the index just past its )
let nesting = 0;
export function skipSubst(s, i, ps) {
  if (++nesting > 150) { nesting = 0; throw new Error("nested too deeply"); }
  try {
    if (!ps && s[i + 1] === "(") {
      const end = arithmeticEnd(s, i);
      if (end > 0) return end;
    }
    return scan(s, i + 1, ps, true).end;
  } finally { nesting--; }
}
// (( … )) at i (s[i] and s[i+1] are "("): the index past its "))" when the inner ( closes right before the outer
// ) (arithmetic, as bash reads it), else -1 (two nested subshells: ((cd x) ))
export function arithmeticEnd(s, i) {
  let depth = 0;
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "(") depth++;
    else if (s[j] === ")" && --depth === 0) return s[j + 1] === ")" ? j + 2 : -1;
  }
  return -1;
}
export const isArithmetic = () => true; // kept for callers: arithmeticEnd now decides
// the $( ) and backtick spans inside an arithmetic expression (bash runs them first)
function arithmeticSpans(body, ps, out) {
  for (const t of subCommands(body, ps)) out.push(t);
}

// A boundary is an unescaped space or metacharacter just before; an escaped one, or a line continuation, is not.
// bash splits words only on space, tab and newline: \v, \f, NBSP and other Unicode spaces are word characters there
// (and the guard deletes CR from a bash command first, as Git Bash does).
const BOUNDARY = { ps: /[\s;|&(){},]/, bash: /[ \t\n;|&()<>]/ };

// bash $'…' escapes, decoded
export function decodeAnsi(b) {
  return b.replace(/\\x([0-9a-fA-F]{1,2})|\\([0-7]{1,3})|\\u([0-9a-fA-F]{1,4})|\\U([0-9a-fA-F]{1,8})|\\(.)/g, (m, h, o, u, U, c) => {
    try {
      return h ? String.fromCharCode(parseInt(h, 16)) : o ? String.fromCharCode(parseInt(o, 8)) : u ? String.fromCharCode(parseInt(u, 16))
        : U ? String.fromCodePoint(parseInt(U, 16)) : ({ n: "\n", t: "\t", r: "\r", e: "\x1b", a: "\x07", b: "\b", f: "\f", v: "\v" })[c] ?? c;
    } catch { return "?"; }
  });
}
// A here-document's delimiter word at i (just after << or <<-): its text with the quoting taken out, and where it ends.
function heredocWord(s, i) {
  let j = i;
  while (s[j] === " " || s[j] === "\t") j++;
  let word = "";
  const begin = j;
  while (j < s.length && !/[ \t\n;&|()<>]/.test(s[j])) {
    const c = s[j];
    if (c === "$" && s[j + 1] === "'") { const e = skipAnsi(s, j); if (e < 0) return null; word += decodeAnsi(s.slice(j + 2, e - 1)); j = e; continue; }
    if (c === "$" && s[j + 1] === '"') { j++; continue; } // $"EOF" means EOF
    if (c === "'") { const e = skipSingle(s, j, false); if (e < 0) return null; word += s.slice(j + 1, e - 1); j = e; continue; }
    if (c === '"') { const e = skipDouble(s, j, false); if (e < 0) return null; word += s.slice(j + 1, e - 1).replace(/\\([$`"\\])/g, "$1"); j = e; continue; }
    if (c === "\\") { word += s[j + 1] ?? ""; j += 2; continue; }
    // $( ), ${ }, $[ ] and `…` stay in the word as written: bash takes them literally, ( ) and all
    const lit = c === "$" && s[j + 1] === "(" ? skipSubst(s, j + 1, false) : c === "$" && s[j + 1] === "{" ? skipParam(s, j + 1, false)
      : c === "$" && s[j + 1] === "[" ? (s.indexOf("]", j) < 0 ? -1 : s.indexOf("]", j) + 1) : c === "`" ? skipBacktick(s, j) : 0;
    if (lit < 0) return null;
    if (lit > 0) { word += s.slice(j, lit); j = lit; continue; }
    word += c; j++;
  }
  return j > begin ? { word, end: j, quoted: /['"\\]/.test(s.slice(begin, j)) } : null;
}

function scan(s, start, ps, inner) {
  const out = [];
  const braces = []; // true for a block brace, false for ${…}, @{…}, HEAD@{0} and the like
  let cur = "", depth = 0, pending = [];
  let boundary = true; // the next character starts a word
  let cases = 0; // open case … esac inside $( ): their pattern ) does not close it
  const push = (x) => { if (!inner) out.push(x); };
  const wordStartAt = () => boundary;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    const wasBoundary = boundary;
    boundary = (ps ? BOUNDARY.ps : BOUNDARY.bash).test(c);
    // line continuations: removed, so the next line carries on this one
    if (!ps && c === "\\" && (s[i + 1] === "\n" || (s[i + 1] === "\r" && s[i + 2] === "\n"))) { i += s[i + 1] === "\r" ? 2 : 1; boundary = wasBoundary; continue; }
    if (ps && c === "`" && (s[i + 1] === "\n" || (s[i + 1] === "\r" && s[i + 2] === "\n"))) { i += s[i + 1] === "\r" ? 2 : 1; cur += " "; boundary = wasBoundary; continue; }
    if ((!ps && c === "\\") || (ps && c === "`")) { cur += c + (s[i + 1] ?? ""); i++; boundary = false; continue; }
    if (c === "\n") {
      if (!inner) { push(cur); cur = ""; } else cur += c;
      // here-document bodies start on the next line and run to their delimiter line
      for (const h of pending) {
        let j = i + 1, joined = null;
        const tabs = (x) => (h.strip ? x.replace(/^\t+/, "") : x);
        for (;;) {
          if (j >= s.length) { i = s.length; break; }
          let e = s.indexOf("\n", j);
          if (e < 0) e = s.length;
          const line = s.slice(j, e).replace(/\r$/, "");
          const logical = joined == null ? tabs(line) : joined + tabs(line);
          if (tabs(line) === h.word || logical === h.word) { i = e; break; }
          joined = !h.quoted && /(^|[^\\])(\\\\)*\\$/.test(line) ? logical.slice(0, -1) : null;
          if (inner) cur += line + "\n"; else out.push((h.quoted ? BODY : XBODY) + line);
          j = e + 1;
        }
      }
      pending = [];
      continue;
    }
    // comments, only where a word starts: PowerShell <# … #>, and # to the end of the line
    if (ps && c === "<" && s[i + 1] === "#" && wasBoundary) {
      const e = s.indexOf("#>", i + 2);
      i = e < 0 ? s.length : e + 1;
      continue;
    }
    if (c === "#" && wasBoundary) {
      while (i + 1 < s.length && s[i + 1] !== "\n") i++;
      continue;
    }
    // quoted text and expansions are copied whole
    // after quoted text PowerShell starts a new token (so 'a'#… is a comment); bash does not
    const copy = (e) => { if (e < 0) { cur += s.slice(i); i = s.length; return; } cur += s.slice(i, e); i = e - 1; boundary = ps; };
    if (!ps && c === "$" && s[i + 1] === "'") { copy(skipAnsi(s, i)); continue; }
    if (c === "'") { copy(skipSingle(s, i, ps)); continue; }
    if (c === '"') { copy(skipDouble(s, i, ps)); continue; }
    if (ps && c === "@" && (s[i + 1] === "'" || s[i + 1] === '"') && /^[ \t]*\r?\n/.test(s.slice(i + 2))) {
      const end = "\n" + s[i + 1] + "@";
      const e = s.indexOf(end, i + 2);
      copy(e < 0 ? -1 : e + end.length);
      continue;
    }
    if (!ps && c === "`") { copy(skipBacktick(s, i)); continue; }
    if (c === "$" && s[i + 1] === "(") { const e = skipSubst(s, i + 1, ps); copy(e); continue; }
    if (!ps && c === "$" && s[i + 1] === "{") { copy(skipParam(s, i + 1, ps)); continue; }
    if (!ps && c === "$" && s[i + 1] === "[") { const e = s.indexOf("]", i + 2); copy(e < 0 ? -1 : e + 1); continue; } // $[ ] arithmetic
    if (!ps && c === "(" && s[i + 1] === "(" && wasBoundary) {
      const e = arithmeticEnd(s, i);
      if (e > 0) { copy(e); continue; } // (( … )) arithmetic: its << is a shift, never a here-document
    }
    // an array subscript in an assignment (a[1<<2]=5, arr=([1<<2]=5)): bash reads it as arithmetic
    if (!ps && wasBoundary) {
      const m = /^(?:[A-Za-z_]\w*)?\[[^\]\n]*\]\+?=/.exec(s.slice(i, i + 4096));
      if (m) { cur += m[0]; i += m[0].length - 1; boundary = false; continue; }
    }
    // here-documents (not <<< here-strings)
    if (!ps && c === "<" && s[i + 1] === "<" && s[i + 2] !== "<") {
      const strip = s[i + 2] === "-";
      const w = heredocWord(s, i + 2 + (strip ? 1 : 0));
      if (w) { pending.push({ word: w.word, strip, quoted: w.quoted }); cur += s.slice(i, w.end); i = w.end - 1; continue; }
    }
    if (inner) {
      if (!ps && wasBoundary && /^case\s/.test(s.slice(i, i + 5))) cases++;
      if (!ps && wasBoundary && /^esac(?![\w-])/.test(s.slice(i, i + 5)) && cases > 0) cases--;
      if (c === "(") depth++;
      else if (c === ")" && cases > 0 && depth === 0) { cur += c; continue; }
      else if (c === ")") { if (depth === 0) return { end: i + 1 }; depth--; }
      cur += c;
      continue;
    }
    // PowerShell 5.1's & is the call operator (& $c app), not a separator
    if (ps && c === "&" && s[i + 1] !== "&") { cur += c; continue; }
    // redirections that use | or & are not separators: >| &> >& <&
    if (c === "|" && /[>]$/.test(cur)) { cur += c; continue; }
    if (c === "&" && (/[<>]$/.test(cur) || s[i + 1] === ">")) { cur += c; continue; }
    if (c === ";" || c === "&" || c === "|") {
      push(cur);
      cur = "";
      let sep = c;
      while (i + 1 < s.length && (s[i + 1] === "&" || s[i + 1] === "|" || (c === ";" && s[i + 1] === ";"))) sep += s[++i];
      if (c !== ";") push(JOIN + sep); // && || & |: the statements either side may not run here, or run in a subshell
      continue;
    }
    if (c === "{") {
      const block = ps
        ? !/[$@]$/.test(cur)
        // bash: { is a block only where a command starts and when whitespace follows ({gi,commi}t is a word)
        : /\s/.test(s[i + 1] ?? " ") && (cur.trim() === "" || /(?:^|\s)(?:[\w.-]+\s*\(\s*\)|function\s+[\w.-]+(?:\s*\(\s*\))?)\s*$/.test(cur));
      braces.push(block);
      if (block) { push(cur); push(OPEN); cur = ""; continue; }
    }
    if (c === "}" && braces.length) {
      if (braces.pop()) { push(cur); push(CLOSE); cur = ""; continue; }
    }
    cur += c;
  }
  if (inner) return { end: -1 };
  if (cur) out.push(cur);
  return { out, end: s.length };
}

export function splitStatements(cmd, ps) {
  nesting = 0;
  return scan(cmd, 0, ps, false).out;
}

// The text the shell runs inside a statement: every $( ), backtick span and ( ) group or sub-expression, also
// inside double quotes, never inside single quotes. An unclosed one gives the rest of the statement.
export function subCommands(stmt, ps) {
  const out = [];
  const take = (i, open) => { // s[i] is the ( of $( or a group
    const e = skipSubst(stmt, i, ps);
    if (e < 0) { out.push(stmt.slice(i + open)); return stmt.length; }
    if (!ps && stmt[i + 1] === "(" && arithmeticEnd(stmt, i) === e) arithmeticSpans(stmt.slice(i + 2, e - 2), ps, out);
    else out.push(stmt.slice(i + 1, e - 1));
    return e;
  };
  const inDouble = (from, to) => {
    for (let i = from; i < to; i++) {
      if ((!ps && stmt[i] === "\\") || (ps && stmt[i] === "`")) { i++; continue; }
      if (stmt[i] === "$" && stmt[i + 1] === "(") { i = take(i + 1, 1) - 1; continue; }
      if (!ps && stmt[i] === "`") { const e = skipBacktick(stmt, i); if (e < 0) { out.push(stmt.slice(i + 1)); return; } out.push(stmt.slice(i + 1, e - 1)); i = e - 1; }
    }
  };
  for (let i = 0; i < stmt.length; i++) {
    const c = stmt[i];
    if ((!ps && c === "\\") || (ps && c === "`")) { i++; continue; }
    if (!ps && c === "$" && stmt[i + 1] === "'") { const e = skipAnsi(stmt, i); if (e < 0) break; i = e - 1; continue; }
    if (c === "'") { const e = skipSingle(stmt, i, ps); if (e < 0) break; i = e - 1; continue; }
    if (c === '"') { const e = skipDouble(stmt, i, ps); inDouble(i + 1, e < 0 ? stmt.length : e - 1); if (e < 0) break; i = e - 1; continue; }
    if (c === "$" && stmt[i + 1] === "(") { i = take(i + 1, 1) - 1; continue; }
    if (!ps && c === "`") { const e = skipBacktick(stmt, i); if (e < 0) { out.push(stmt.slice(i + 1)); break; } out.push(stmt.slice(i + 1, e - 1)); i = e - 1; continue; }
    if (c === "(") { i = take(i, 1) - 1; continue; }
  }
  return out;
}
