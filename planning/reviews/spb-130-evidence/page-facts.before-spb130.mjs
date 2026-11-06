// What a page write must not quietly lose, read from a page as the connection returns it
// (pg_read_page, the LightPage shape). Ported in spirit from Titan Time's compiled-page checks
// (check_page_semantics.py, check_page_order.py), but run on the live model straight after the
// write, so no save or run is needed.
//
// Per named widget: its type, captions and texts, the attributes it binds, what its action
// runs or opens, its classes and design properties, and whether it sits inside a Data grid 2.
// Per parent: the order of its named children.
//
// compareFacts reports only losses and moves: a widget gone, a caption or binding gone or
// changed, an action changed (who can see a button follows the action's security), sections
// reordered, styling gone. Additions are the edit itself and are not reported.

const DATAGRID = /datagrid\.Datagrid$/i;
const TEXT_KEYS = /^(ct:|t:)?(caption|content|header|label|placeholder|placeholderTemplate|tooltip|title|text|emptyOptionCaption)$/i;

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

// A Text / ClientTemplate value as one string. Shapes seen over the connection:
//   "plain"                                     (as sent on create)
//   { $Type: Pages$ClientTemplate, "t:template": { $Type: Texts$Text, translations: [{ text }] } }
//   { $Type: Texts$Text, translations: [{ languageCode, text }] }
// plus { template } / { text } forms. A translation with no text counts as "".
function textOf(v) {
  if (v == null) return null;
  if (typeof v === "string") return v;
  if (!isObj(v)) return null;
  if (Array.isArray(v.translations)) return v.translations.map((t) => (t && typeof t.text === "string" ? t.text : "")).join(" | ");
  if (Array.isArray(v.items)) return v.items.map((t) => (t && typeof t.text === "string" ? t.text : "")).join(" | ");
  for (const k of ["t:template", "template", "t:text", "text", "caption"]) {
    if (k in v) { const t = textOf(v[k]); if (t != null) return t; }
  }
  return null;
}

// Every "Module.Entity.Attribute" / "Module.Document" reference inside a value, sorted.
function refsIn(v, keyFilter) {
  const out = new Set();
  const walk = (x, key) => {
    if (typeof x === "string") {
      if ((!keyFilter || keyFilter.test(key || "")) && /^[A-Za-z_]\w*\.[A-Za-z_]\w*(\.[A-Za-z_]\w*)?$/.test(x)) out.add(x);
    } else if (Array.isArray(x)) x.forEach((y) => walk(y, key));
    else if (isObj(x)) for (const [k, y] of Object.entries(x)) walk(y, k);
  };
  walk(v);
  return [...out].sort();
}

const stable = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

// Page JSON -> { widgets: { name: {...} }, order: { parentKey: [names] }, unnamed }.
export function extractFacts(page) {
  const widgets = {};
  const order = {};
  let unnamed = 0;
  // `owner` is the nearest named widget above (or "page"); `slot` is the property path from it.
  const walk = (node, owner, slot, inGrid) => {
    if (Array.isArray(node)) {
      const names = [];
      node.forEach((n, i) => {
        if (isObj(n) && typeof n.name === "string" && n.name) names.push(n.name);
        walk(n, owner, `${slot}[${i}]`, inGrid);
      });
      if (names.length > 1) order[`${owner} ${slot.replace(/\[\d+\]/g, "[]")}`] = (order[`${owner} ${slot.replace(/\[\d+\]/g, "[]")}`] || []).concat(names);
      return;
    }
    if (!isObj(node)) return;
    const type = node.$Type || "";
    const isWidget = typeof node.name === "string" && node.name && /\$/.test(type) && !/\$(WidgetObject|Appearance|ConditionalVisibilitySettings)$/.test(type);
    let me = owner;
    if (isWidget) {
      me = node.name;
      const texts = {};
      for (const [k, v] of Object.entries(node)) {
        if (TEXT_KEYS.test(k)) {
          const t = textOf(v);
          if (t != null) texts[k.replace(/^c?t:/, "")] = t;
        }
      }
      const obj = isObj(node.object) ? node.object : {};
      // A pluggable widget's settings, its Data grid columns included, belong to it: their
      // texts and bindings count as its own. Named widgets inside (column content) are their own.
      const objBinds = [];
      const ownSettings = (v, at) => {
        if (Array.isArray(v)) return v.forEach((x, i) => ownSettings(x, `${at}[${i}]`));
        if (!isObj(v) || (typeof v.name === "string" && v.name && "appearance" in v)) return;
        for (const [k, x] of Object.entries(v)) {
          if (/^c?t:/.test(k) && /caption|label|header|placeholder|title|text|tooltip|exportValue/i.test(k)) {
            const t = textOf(x);
            if (t) texts[`${at}${at ? "." : ""}${k.replace(/^c?t:/, "")}`] = t;
          } else if (k === "attribute" || k === "attributeRef" || k === "datasource" || k === "entityRef" || k === "attributes") {
            objBinds.push(...refsIn(x, null));
          } else if (Array.isArray(x) || isObj(x)) ownSettings(x, `${at}${at ? "." : ""}${k}`);
        }
      };
      ownSettings(obj, "");
      const binds = [...new Set([...refsIn({ a: node.attributeRef, b: node.attribute, c: node.attributePath, d: node.dataSource, e: node.datasource }, null), ...objBinds])].sort();
      const action = node.action ? stable(node.action) : null;
      const app = isObj(node.appearance) ? node.appearance : {};
      const dp = isObj(app.designProperties) ? app.designProperties : {};
      const cvs = isObj(node.conditionalVisibilitySettings) ? node.conditionalVisibilitySettings : null;
      if (widgets[me]) me = `${me}#${Object.keys(widgets).filter((n) => n.startsWith(`${node.name}#`)).length + 2}`;
      widgets[me] = {
        type: type.replace(/^.*\$/, "") + (node.widgetId ? ` ${String(node.widgetId).split(".").pop()}` : ""),
        parent: owner,
        texts,
        binds,
        action,
        actionRefs: node.action ? refsIn(node.action) : [],
        class: typeof app.class === "string" ? app.class : "",
        designProperties: dp,
        visibleTo: cvs && Array.isArray(cvs.moduleRoles) ? [...cvs.moduleRoles].sort() : [],
        visibleIf: cvs && typeof cvs.expression === "string" ? cvs.expression : "",
        inDataGrid: !!inGrid,
      };
    } else if (typeof node.name !== "string" && /\$/.test(type) && /Pages\$|CustomWidgets\$CustomWidget$/.test(type) && !/\$(Appearance|Content|ConditionalVisibilitySettings|ClientTemplate|Text|Translation|AttributeRef|PageParameter|LocalVariable)$/.test(type) && "appearance" in node) {
      unnamed++;
    }
    const grid = inGrid || (isWidget && DATAGRID.test(String(node.widgetId || "")));
    for (const [k, v] of Object.entries(node)) {
      if (k === "appearance" || k === "action") continue;
      if (Array.isArray(v) || isObj(v)) walk(v, me, isWidget ? k : `${slot}.${k}`, grid);
    }
  };
  walk(page, "page", "", false);
  // The page itself: its title, layout and parameters.
  if (isObj(page)) {
    const t = textOf(page.title);
    widgets["(page)"] = {
      type: "Page", parent: "", texts: t != null ? { title: t } : {},
      binds: [...new Set([...(typeof page.layout === "string" && page.layout ? [page.layout] : []), ...refsIn(page.parameters || [], null)])].sort(),
      action: null, actionRefs: [], class: "", designProperties: {}, visibleTo: [], visibleIf: "", inDataGrid: false,
    };
  }
  return { widgets, order, unnamed };
}

const fmt = (o) => (Object.keys(o).length ? Object.entries(o).map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ") : "(none)");

// Losses and moves between two extractFacts results. Each finding: { kind, widget, text }.
//   kinds: LOST, CAPTION, BINDING, ACTION, VISIBILITY, ORDER, STYLE, GRID-STYLE
// GRID-STYLE is a design property lost inside a Data grid 2: the connection cannot write it
// back, so it goes on Josh's list to set by hand in Studio Pro.
export function compareFacts(before, after) {
  const out = [];
  const A = after.widgets;
  for (const [name, b] of Object.entries(before.widgets)) {
    const a = A[name];
    if (!a) {
      out.push({ kind: "LOST", widget: name, text: `${name} (${b.type}) is no longer on the page` + (b.actionRefs.length ? `; it ran ${b.actionRefs.join(", ")}` : "") });
      continue;
    }
    for (const [k, v] of Object.entries(b.texts)) {
      if (!(k in a.texts)) out.push({ kind: "CAPTION", widget: name, text: `${name}: ${k} "${v}" is gone` });
      else if (a.texts[k] !== v) out.push({ kind: "CAPTION", widget: name, text: `${name}: ${k} was "${v}", now "${a.texts[k]}"` });
    }
    const lostBinds = b.binds.filter((x) => !a.binds.includes(x));
    if (lostBinds.length) out.push({ kind: "BINDING", widget: name, text: `${name}: no longer shows or reads ${lostBinds.join(", ")}` });
    if (b.action !== a.action) {
      out.push({ kind: "ACTION", widget: name, text: `${name}: its action changed (was ${b.actionRefs.join(", ") || "an action with no reference"}, now ${a.actionRefs.join(", ") || (a.action ? "an action with no reference" : "no action")}). Who can see a button follows its action's security, so who sees it may have changed.` });
    }
    if (b.visibleTo.join() !== a.visibleTo.join() || b.visibleIf !== a.visibleIf) {
      out.push({ kind: "VISIBILITY", widget: name, text: `${name}: its visibility settings changed (roles ${b.visibleTo.join(", ") || "none"} -> ${a.visibleTo.join(", ") || "none"}${b.visibleIf !== a.visibleIf ? `; condition "${b.visibleIf}" -> "${a.visibleIf}"` : ""})` });
    }
    const lostDp = Object.fromEntries(Object.entries(b.designProperties).filter(([k, v]) => stable(a.designProperties[k]) !== stable(v)));
    if (Object.keys(lostDp).length) {
      out.push(b.inDataGrid
        ? { kind: "GRID-STYLE", widget: name, text: `${name} (inside a data grid): design properties lost: ${fmt(lostDp)}. The connection can't write these back; set them by hand in Studio Pro.` }
        : { kind: "STYLE", widget: name, text: `${name}: design properties changed: was ${fmt(lostDp)}, now ${fmt(Object.fromEntries(Object.keys(lostDp).map((k) => [k, a.designProperties[k] ?? "(unset)"])))}` });
    }
    const lostClasses = b.class.split(/\s+/).filter((c) => c && !a.class.split(/\s+/).includes(c));
    if (lostClasses.length) out.push({ kind: "STYLE", widget: name, text: `${name}: classes gone: ${lostClasses.join(" ")}` });
  }
  // Order: for each parent list present on both sides, the names on both sides must keep
  // their relative order. Additions and removals are reported elsewhere.
  for (const [key, bNames] of Object.entries(before.order)) {
    const aNames = after.order[key];
    if (!aNames) continue;
    const common = bNames.filter((n) => aNames.includes(n));
    const aCommon = aNames.filter((n) => common.includes(n));
    if (common.join() !== aCommon.join()) {
      out.push({ kind: "ORDER", widget: key.split(" ")[0], text: `inside ${key.split(" ")[0]}: order was ${common.join(", ")}; now ${aCommon.join(", ")}` });
    }
  }
  // A widget that moved to another parent.
  for (const [name, b] of Object.entries(before.widgets)) {
    const a = A[name];
    if (a && a.parent !== b.parent) out.push({ kind: "ORDER", widget: name, text: `${name} moved from ${b.parent} to ${a.parent}` });
  }
  return out;
}

// Design properties on widgets inside Data grid 2 columns: the list to hand Josh before a
// write to the page, since a write anywhere on the page can strip them.
export function gridStyling(facts) {
  return Object.entries(facts.widgets)
    .filter(([, w]) => w.inDataGrid && Object.keys(w.designProperties).length)
    .map(([name, w]) => ({ widget: name, designProperties: w.designProperties }));
}
