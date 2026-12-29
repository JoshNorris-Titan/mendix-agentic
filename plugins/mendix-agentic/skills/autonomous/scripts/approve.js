// The approval section on the plan page: shows whether the plan is approved, and an Approve button
// when it isn't, which sends the hash of what this page shows (data-hash) so a newer version can't be approved
// unseen. Nobody signs in to this page, so it never says who approved. The summary page has no approval here. Talks only to the server that served the page.
(function () {
  var box = document.getElementById('approval');
  if (!box) return;
  var ticket = box.dataset.ticket, gate = box.dataset.gate, hash = box.dataset.hash;
  if (gate !== 'plan') return;
  var label = 'the plan';
  function render(st) {
    box.hidden = false;
    box.innerHTML = '';
    var head = document.createElement('span'); head.className = 'kind'; head.textContent = 'Approval';
    var msg = document.createElement('p'); msg.setAttribute('role', 'status');
    box.append(head, msg);
    if (st.ok) { msg.className = 'ok'; msg.textContent = 'Approved at ' + new Date(st.at).toLocaleString() + '. Who pressed Approve isn’t known.'; return; }
    msg.textContent = st.at ? 'An earlier version was approved at ' + new Date(st.at).toLocaleString() + ' (who pressed Approve isn’t known), and the plan has changed since. Approve this version to go on.'
      : 'Nothing happens until ' + label + ' is approved.';
    var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Approve ' + label;
    b.onclick = function () {
      b.disabled = true;
      fetch('/approve', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: ticket, gate: gate, hash: hash }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); }); })
        .then(load)
        .catch(function (e) { b.disabled = false; msg.className = 'err'; msg.textContent = 'Not recorded: ' + e.message; });
    };
    box.append(b);
  }
  function load() {
    fetch('/status?ticket=' + encodeURIComponent(ticket), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (s) { render(s[gate]); })
      .catch(function () { box.hidden = false; box.textContent = 'Couldn’t reach the box to check the approval.'; });
  }
  load();
})();
