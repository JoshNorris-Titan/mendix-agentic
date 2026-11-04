import html, os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)
from rows import GROUPS

src = open(os.path.join(here, '..', 'spb-111-gate-1.html'), encoding='utf-8').read()
head = src[:src.index('<main>')].replace('<title>SPB-111 Gate 1</title>', '<title>SPB-112 Sort</title>')
head = head.replace('main { max-width: 760px;', 'main { max-width: 1080px;')
extra = '''<style>
.grp { display: grid; gap: 10px; }
.grp h3 { font: 600 1.1rem/1.2 var(--display); margin: 0; }
.tbl { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.tbl th, .tbl td { text-align: left; vertical-align: top; padding: 8px 10px; border-top: 1px solid var(--line); font-size: 14px; }
.tbl th { font: 600 12px/1.3 var(--body); color: var(--muted); text-transform: uppercase; letter-spacing: .04em; border-top: 0; }
.tbl td.id { font: 500 12px/1.6 var(--mono); color: var(--muted); white-space: nowrap; }
.tbl select { font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 2px 4px; }
.tbl select.changed { border-color: var(--human); outline: 1px solid var(--human); }
.where { color: var(--muted); }
.b { display: inline-block; font: 500 11px/1.5 var(--mono); padding: 0 6px; border-radius: 4px; background: var(--accent-soft); color: var(--accent); white-space: nowrap; }
.b.split { background: var(--human-soft); color: var(--human); }
.already { color: var(--muted); font-size: 14px; }
.counts { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 14px; color: var(--muted); }
.counts b { color: var(--ink); }
@media (max-width: 720px) {
  .tbl thead { display: none; }
  .tbl, .tbl tbody, .tbl tr, .tbl td { display: block; width: 100%; }
  .tbl tr { border-top: 1px solid var(--line); padding: 6px 0; }
  .tbl td { border: 0; padding: 3px 10px; }
}
</style>
'''
MARK = {'S': 'Suite', 'P': 'Project', 'O': 'Out of date'}
BUCKET = {
  'here': ('this ticket', ''),
  'sd': ('screen demo targets', 'split'),
  'pc': ('pre-commit on 11.12', 'split'),
  'pg': ('screen-edit safety', 'split'),
  'mx': ('write guards', 'split'),
  '102': ('project move', 'split'),
}
counts = {'S': 0, 'P': 0, 'O': 0}
parts = []
for name, rows, already in GROUPS:
    trs = []
    for rid, what, mark, where, bucket in rows:
        counts[mark] += 1
        opts = ''.join(f'<option value="{k}"{" selected" if k == mark else ""}>{v}</option>' for k, v in MARK.items())
        bl, bc = BUCKET[bucket]
        trs.append(f'<tr><td class="id">{rid}</td><td>{html.escape(what)}</td>'
                   f'<td><select data-id="{rid}" data-orig="{mark}" aria-label="Mark for {rid}">{opts}</select></td>'
                   f'<td class="where">{html.escape(where)}</td><td><span class="b {bc}">{bl}</span></td></tr>')
    parts.append(f'''<div class="grp"><h3>{html.escape(name)}</h3>
<table class="tbl"><thead><tr><th>#</th><th>What differs</th><th>Mark</th><th>Where it goes / why</th><th>Done in</th></tr></thead>
<tbody>{''.join(trs)}</tbody></table>
<p class="already"><b>Already in the suite:</b> {html.escape(already)}</p></div>''')

total = sum(counts.values())
def q(n, legend, why, opts):
    labels = []
    for i, (val, text) in enumerate(opts):
        rec = ' <span class="rec">Recommended</span>' if i == 0 else ''
        labels.append(f'<label class="opt"><input type="radio" name="q{n}" value="{html.escape(val)}"{" checked" if i == 0 else ""}><span>{html.escape(text)}{rec}</span></label>')
    labels.append(f'<label class="opt"><input type="radio" name="q{n}" value="Not sure, ticket it"><span>Not sure, ticket it</span></label>')
    return f'<fieldset><legend>{n}. {html.escape(legend)}</legend><p class="why">{html.escape(why)}</p>{"".join(labels)}</fieldset>'

questions = [
  q(1, 'Screen demos of the design mirror and of cloud dev (rows marked "screen demo targets")',
    'Both projects moved to recording the mirror; only Titan records cloud dev. This is a new way of recording, not a merge of text.',
    [('Its own ticket', 'Its own ticket, next after this one'), ('Here', 'Here, in this ticket')]),
  q(2, 'The pre-commit check on 11.12 projects (rows marked "pre-commit on 11.12")',
    'The change-list fallback, the lint step, the switch that turns unit tests off, extra project checks, and hands-off runs not adding e2e specs. Each changes how a gate behaves.',
    [('Its own ticket', 'Its own ticket, next after this one'), ('Here', 'Here, in this ticket')]),
  q(3, 'Undoing a screen edit and the screen check (rows marked "screen-edit safety")',
    'Needs testing against real screens on the throwaway app.',
    [('Its own ticket', 'Its own ticket'), ('Here', 'Here, in this ticket')]),
  q(4, 'Guards against command-line writes and writes into the checkout (rows marked "write guards")',
    'New refusals; Titan Time edits theme files in its checkout on purpose, so it needs an allowed list.',
    [('Its own ticket', 'Its own ticket'), ('Here', 'Here, in this ticket')]),
  q(5, 'Each project\'s missing settings and its own rules (rows marked "project move")',
    'Ticket board, app id, lint on, which-app checks, never-say words, and Titan\'s and WebCoQuote\'s own rules. Writing them touches the projects\' files.',
    [('In SPB-102', 'In SPB-102, as each project moves onto the suite (its checklist gets these rows)'), ('Here', 'Here, in this ticket')]),
]

main = f'''<main>
  <header>
    <span class="eyebrow">SPB-112 · The sort · waiting for your approval</span>
    <h1>Every difference between the copies and the suite, and where each one goes</h1>
    <p>Each copy was compared with the suite by a reader with no other context, line by line. Below, one row per difference that matters, marked <b>Suite</b> (a general improvement that goes into the suite), <b>Project</b> (that project's own fact or rule) or <b>Out of date</b> (the suite already does it better, or it no longer applies). What the suite already has is summed up under each table. Change any mark with its menu; changed marks are outlined and go in the copied answers.</p>
    <div class="counts"><span><b>{total}</b> rows</span><span><b>{counts["S"]}</b> suite</span><span><b>{counts["P"]}</b> project</span><span><b>{counts["O"]}</b> out of date</span></div>
  </header>

  <section class="summary">
    <p><b>What surprised me.</b> Your personal microflow tidier is older than the suite's, not newer: the inventory read the date of a cache file. Titan Time and WebCoQuote's model review is one document; every difference between them is a project fact. Two things no copy had: neither project has its ticket board, app id or lint switched on in its settings, so several suite tools would stop at once there today; and the suite's closing summary leans on your personal "what changed" skill, which isn't in the suite.</p>
    <p class="moved"><b>Where my reading has moved:</b> about a third of the suite rows aren't merges of text. They change how a gate behaves (recording the mirror, a pre-commit check that works on 11.12, new guards). I'd do the text merges, the lint shortcuts, the one launcher and the closing summary here, and give the rest their own tickets (questions 1 to 4). The project rows go to each project's move (question 5).</p>
  </section>

  <section>
    <h2>The sort</h2>
    {''.join(parts)}
  </section>

  <section>
    <h2>Questions</h2>
    <form id="answers">
      {''.join(questions)}
      <fieldset>
        <legend>Anything else?</legend>
        <textarea id="notes" placeholder="Corrections, or just 'approved'."></textarea>
      </fieldset>
      <div class="actions">
        <button type="submit" id="copy">Copy answers</button>
        <span id="status" role="status"></span>
      </div>
      <textarea id="out" hidden readonly></textarea>
    </form>
  </section>
</main>
'''
script = '''<script>
const NAMES = {S: 'Suite', P: 'Project', O: 'Out of date'};
document.querySelectorAll('select[data-id]').forEach(s => s.addEventListener('change', () => s.classList.toggle('changed', s.value !== s.dataset.orig)));
document.getElementById('answers').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pick = (n) => (document.querySelector('input[name="' + n + '"]:checked') || {}).value || '(none)';
  const changed = [...document.querySelectorAll('select[data-id]')].filter(s => s.value !== s.dataset.orig)
    .map(s => '  ' + s.dataset.id + ': ' + NAMES[s.dataset.orig] + ' -> ' + NAMES[s.value]);
  const notes = document.getElementById('notes').value.trim();
  const text = [
    'SPB-112 sort answers',
    'Changed marks: ' + (changed.length ? '\\n' + changed.join('\\n') : 'none'),
    '1. Screen demo targets: ' + pick('q1'),
    '2. Pre-commit on 11.12: ' + pick('q2'),
    '3. Screen-edit safety: ' + pick('q3'),
    '4. Write guards: ' + pick('q4'),
    '5. Project settings and rules: ' + pick('q5'),
    'Notes: ' + (notes || '(none)')
  ].join('\\n');
  const status = document.getElementById('status');
  const out = document.getElementById('out');
  try {
    await navigator.clipboard.writeText(text);
    out.hidden = true;
    status.textContent = 'Copied. Paste it into the chat.';
  } catch {
    out.value = text; out.hidden = false; out.rows = 10; out.select();
    status.textContent = 'Copy was blocked. The text is selected below, press Ctrl+C.';
  }
});
</script>
'''
out = os.path.join(here, '..', 'spb-112-sort.html')
open(out, 'w', encoding='utf-8').write(head + extra + main + script)
print(out, counts, total)
