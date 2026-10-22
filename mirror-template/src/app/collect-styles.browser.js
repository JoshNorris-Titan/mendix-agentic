/*
 * The computed-style dump, run IN the page by `shot` (src/app/shot-core.ts reads this file as text
 * and evaluates it — plain JS, so no bundler or transpiler helper can leak into the page).
 * Not a module: the file is ONE function expression, called with the options object.
 *
 * Every element under <body> is recorded, keyed by WIDGET NAME:
 *   "<name>"                      an element carrying the class mx-name-<name> (the widget itself)
 *   "<name> › <step> › <step>"    an element inside that widget that belongs to no nested widget
 *                                 (a FormGroup's label, a button's icon span, …)
 *   "(runtime) › <step> › …"      an element outside every widget (the popup window, .mx-page, …)
 *   "<key>::before" / "::after"   a pseudo-element with content (not "none" / "normal")
 * A step is `tag#id.class.class` (classes sorted, mx-name-* left out; the id only when it is a
 * plain name, not a widget-derived one), with `:nth(i)` added when a sibling has the same step. A widget name used more than once (list items) becomes `name#1`,
 * `name#2`, … in document order. The widget's own class list is recorded as the pseudo-property
 * "@class" (its classes are not in its key).
 *
 * For each: `box` = [x, y, width, height] of getBoundingClientRect() in document coordinates,
 * rounded to 1/100 px, and `style` = the listed computed properties. Elements inside the
 * unresolved-marker banner are skipped (a page with one fails `shot` anyway).
 */
(function collectMirrorStyles(opts) {
  var PROPS = opts.properties;
  var PSEUDO = opts.pseudoProperties;
  var r2 = function (n) {
    return Math.round(n * 100) / 100;
  };
  var nameOf = function (el) {
    for (var i = 0; i < el.classList.length; i++) {
      var c = el.classList[i];
      if (c.indexOf("mx-name-") === 0) return c.slice(8);
    }
    return null;
  };
  var bannerSel = opts.bannerSelector;
  var skip = { SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, TEMPLATE: 1, NOSCRIPT: 1 };
  var all = Array.prototype.slice.call(document.body.querySelectorAll("*")).filter(function (el) {
    return !skip[el.tagName] && !(bannerSel && el.closest(bannerSel));
  });

  // Widget keys: name, or name#k when the name occurs more than once.
  var counts = {};
  all.forEach(function (el) {
    var n = nameOf(el);
    if (n) counts[n] = (counts[n] || 0) + 1;
  });
  var seen = {};
  var widgetKey = new Map();
  all.forEach(function (el) {
    var n = nameOf(el);
    if (!n) return;
    seen[n] = (seen[n] || 0) + 1;
    widgetKey.set(el, counts[n] > 1 ? n + "#" + seen[n] : n);
  });

  var stepSig = function (el) {
    var cls = Array.prototype.filter
      .call(el.classList, function (c) {
        return c.indexOf("mx-name-") !== 0;
      })
      .sort();
    // A plain id (#root, #mxui_widget_Window_0) is part of the step; a widget-derived id (with dots) is not.
    var id = el.id && /^[A-Za-z][\w-]*$/.test(el.id) ? "#" + el.id : "";
    return el.localName + id + (cls.length ? "." + cls.join(".") : "");
  };
  var step = function (el) {
    var sig = stepSig(el);
    var parent = el.parentElement;
    if (!parent) return sig;
    var same = Array.prototype.filter.call(parent.children, function (s) {
      return stepSig(s) === sig;
    });
    return same.length > 1 ? sig + ":nth(" + (same.indexOf(el) + 1) + ")" : sig;
  };
  var keyOf = function (el) {
    var own = widgetKey.get(el);
    if (own) return own;
    var path = [];
    var cur = el;
    while (cur && cur !== document.body) {
      var wk = widgetKey.get(cur);
      if (wk) return wk + " › " + path.join(" › ");
      path.unshift(step(cur));
      cur = cur.parentElement;
    }
    return "(runtime) › " + path.join(" › ");
  };

  var sx = window.scrollX;
  var sy = window.scrollY;
  var elements = {};
  all.forEach(function (el) {
    var key = keyOf(el);
    var cs = getComputedStyle(el);
    var style = {};
    for (var i = 0; i < PROPS.length; i++) style[PROPS[i]] = cs.getPropertyValue(PROPS[i]);
    if (widgetKey.has(el)) style["@class"] = Array.prototype.slice.call(el.classList).sort().join(" ");
    var b = el.getBoundingClientRect();
    elements[key] = { tag: el.localName, box: [r2(b.x + sx), r2(b.y + sy), r2(b.width), r2(b.height)], style: style };
    ["::before", "::after"].forEach(function (pseudo) {
      var ps = getComputedStyle(el, pseudo);
      var content = ps.getPropertyValue("content");
      if (!content || content === "none" || content === "normal") return;
      var pstyle = { content: content };
      for (var j = 0; j < PSEUDO.length; j++) pstyle[PSEUDO[j]] = ps.getPropertyValue(PSEUDO[j]);
      elements[key + pseudo] = { tag: pseudo, box: null, style: pstyle };
    });
  });
  return {
    url: location.pathname + location.search,
    viewport: [window.innerWidth, window.innerHeight],
    document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    count: Object.keys(elements).length,
    elements: elements,
  };
});
