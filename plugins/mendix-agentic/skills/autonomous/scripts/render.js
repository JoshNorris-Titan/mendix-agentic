// Renders each markdown block on a review page. The HTML marked makes is cleaned by DOMPurify before it goes in, so
// HTML inside a plan can't run anything (the server's Content-Security-Policy blocks inline scripts as well).
// If either library didn't load, the plain text stays as it is, readable.
document.querySelectorAll('pre.md').forEach(function (pre) {
  try {
    if (!window.marked || !window.DOMPurify) return;
    var d = document.createElement('div'); d.className = 'md';
    d.innerHTML = DOMPurify.sanitize(marked.parse(pre.textContent));
    pre.replaceWith(d);
  } catch (e) {}
});
