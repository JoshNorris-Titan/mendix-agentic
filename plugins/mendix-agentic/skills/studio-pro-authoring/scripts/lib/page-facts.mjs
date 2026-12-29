// What a page write must not quietly lose, read from a page as the connection returns it
// (pg_read_page, the LightPage shape). Ported in spirit from Titan Time's compiled-page checks
// (check_page_semantics.py, check_page_order.py), but run on the live model straight after the
// write, so no save or run is needed.
//
// Per named widget: its type, captions and texts (with what each text's {1}, {2} … shows), the
// attributes it binds, what its action and its field events (on change, on enter, on leave, …)
// run or open, when it can be edited, its classes and design properties, and whether it sits
// inside a Data grid 2. Per parent: the order of its named children.
//
// compareFacts reports only losses and moves: a widget gone, a caption or binding gone or
// changed, an action or field event changed (who can see a button follows the action's
// security), editability changed, sections reordered, styling gone. Additions are the edit
// itself and are not reported.

const DATAGRID = /datagrid\.Datagrid$/i;
const TEXT_KEYS = /^(ct:|t:)?(caption|content|header|label|placeholder|placeholderTemplate|tooltip|title|text|emptyOptionCaption)$/i;

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

// A Text / ClientTemplate value as one string. Shapes seen over the connection:
//   "plain"                                     (as sent on create)
//   { $Type: Pages$ClientTemplate, "t:template": { $Type: Texts$Text, translations: [{ text }] } }
//   { $Type: Texts$Text, translations: [{ languageCode, text }] }
//   { $Type: Texts$Text, translations: [["en_US", "text"]] }           (11.18)
// plus { template } / { text } forms. A translation with no text counts as "".
function textOf(v) {
  if (v == null) return null;
  if (typeof v === "string") return v;
  if (!isObj(v)) return null;
  const said = (t) => (Array.isArray(t) ? t[1] : t && t.text);
  if (Array.isArray(v.translations)) return v.translations.map((t) => (typeof said(t) === "string" ? said(t) : "")).join(" | ");
  if (Array.isArray(v.items)) return v.items.map((t) => (t && typeof t.text === "string" ? t.text : "")).join(" | ");
  for (const k of ["t:template", "template", "t:text", "text", "caption"]) {
    if (k in v) { const t = textOf(v[k]); if (t != null) return t; }
  }
  return null;
}

// The page's title: its languages named once one isn't en_US, in one order, so one that is gone, moved or added shows
function titleOf(v) {
  if (!Array.isArray(v?.translations)) return textOf(v);
  const l = v.translations.map((t) => (Array.isArray(t) ? t : [t?.languageCode ?? "en_US", t?.text])).filter(([, x]) => x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return l.some(([c]) => c !== "en_US") ? l.map(([c, x]) => `${c}: ${x}`).join(" | ") : l[0]?.[1] ?? "";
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

// A text's parameters ({1}, {2} …): the attributes they show (into the widget's binds), and any
// expression or source variable (into its texts, as "<key>{n}" and "<key>{n} source"). They sit
// beside the template in a ClientTemplate.
function paramsOf(v) {
  const refs = [];
  const exprs = {};
  if (!isObj(v) || !Array.isArray(v.parameters)) return { refs, exprs };
  v.parameters.forEach((p, i) => {
    if (!isObj(p)) return;
    refs.push(...refsIn({ a: p.attributeRef, b: p.attribute }, null));
    if (typeof p.expression === "string" && p.expression) exprs[`{${i + 1}}`] = p.expression;
    // where the attribute is read from (a page parameter, a widget, a variable): another source is another value
    const sv = isObj(p.sourceVariable) ? Object.entries(p.sourceVariable).filter(([k, v]) => k !== "$Type" && v != null && v !== "" && v !== false) : [];
    if (sv.length) exprs[`{${i + 1}} source`] = sv.map(([k, v]) => `${k} ${typeof v === "string" ? v : JSON.stringify(v)}`).sort().join(", ");
  });
  return { refs, exprs };
}

// An action value, or null for none: an absent event and Pages$NoClientAction are the same thing
// (a read leaves out an event that does nothing).
const isAction = (v) => isObj(v) && /Action$/.test(String(v.$Type || ""));
const actionOf = (v) => (isAction(v) && !/\$NoClientAction$/.test(v.$Type) ? v : null);

// A conditional visibility or editability setting as one readable line: the attribute and the
// values that switch it on, and the expression.
function conditionOf(c) {
  if (!isObj(c)) return "";
  const parts = [];
  if (typeof c.attribute === "string" && c.attribute) {
    const vals = Array.isArray(c.conditions) ? c.conditions.filter((x) => isObj(x) && x.editableVisible !== false).map((x) => x.attributeValue).filter((x) => x != null) : [];
    parts.push(`${c.attribute}${vals.length ? ` in ${vals.join("|")}` : ""}`);
  }
  if (typeof c.expression === "string" && c.expression) parts.push(c.expression);
  return parts.join("; ");
}

// When a widget can be edited: its own setting (editable on a field, editability on a data view)
// and, when conditional, what decides it (a read keeps the condition after the setting moves off
// Conditional, where it no longer counts).
function editableOf(node) {
  const own = ["editable", "editability"].filter((k) => typeof node[k] === "string" || typeof node[k] === "boolean").map((k) => String(node[k]));
  const cond = own.includes("Conditional") ? conditionOf(node.conditionalEditabilitySettings) : "";
  return [...own, cond ? `if ${cond}` : ""].filter(Boolean).join(" ");
}

const stable = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

// The page's own settings beside the ones "(page)" names: what its read holds of them, and `own`, the ones
// pg_read_page leaves out (page-own.mjs). One that holds others (its appearance) gives one entry each.
const PAGE_PARTS = new Set(["parameters", "layoutCall", "layout", "title", "allowedRoles", "widgets"]);
function settingsOf(page, own) {
  const out = {};
  for (const [k, v] of Object.entries({ ...own, ...page })) {
    if (k.startsWith("$") || PAGE_PARTS.has(k)) continue;
    if (k === "appearance" && isObj(v)) { for (const [f, x] of Object.entries(v)) if (!f.startsWith("$")) out[`${k}.${f}`] = x; }
    else out[k] = v;
  }
  return out;
}

// Page JSON -> { widgets: { name: {...} }, order: { parentKey: [names] }, unnamed }.
export function extractFacts(page, own = null) {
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
      const paramBinds = [];
      const events = {};
      for (const [k, v] of Object.entries(node)) {
        if (TEXT_KEYS.test(k)) {
          const key = k.replace(/^c?t:/, "");
          const t = textOf(v);
          if (t != null) texts[key] = t;
          const p = paramsOf(v);
          paramBinds.push(...p.refs);
          for (const [n, e] of Object.entries(p.exprs)) texts[`${key}${n}`] = e;
        } else if (k !== "action" && actionOf(v)) {
          events[k] = v;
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
          const here = `${at}${at ? "." : ""}${k.replace(/^c?t:/, "")}`;
          // 11.18 leaves the ct: and t: marks out of its keys; there the value says it is a text
          if ((/^c?t:/.test(k) || (isObj(x) && /^(Pages\$ClientTemplate|Texts\$Text)$/.test(x.$Type))) && /caption|label|header|placeholder|title|text|tooltip|exportValue/i.test(k)) {
            const t = textOf(x);
            if (t) texts[here] = t;
            const p = paramsOf(x);
            objBinds.push(...p.refs);
            for (const [n, e] of Object.entries(p.exprs)) texts[`${here}${n}`] = e;
          } else if (isAction(x)) {
            if (actionOf(x)) events[here] = x;
          } else if (k === "attribute" || k === "attributeRef" || k === "datasource" || k === "entityRef" || k === "attributes") {
            objBinds.push(...refsIn(x, null));
          } else if (Array.isArray(x) || isObj(x)) ownSettings(x, `${at}${at ? "." : ""}${k}`);
        }
      };
      ownSettings(obj, "");
      const binds = [...new Set([...refsIn({ a: node.attributeRef, b: node.attribute, c: node.attributePath, d: node.dataSource, e: node.datasource }, null), ...objBinds, ...paramBinds])].sort();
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
        events: Object.fromEntries(Object.entries(events).map(([k, v]) => [k, { action: stable(v), refs: refsIn(v) }])),
        editable: editableOf(node),
        class: typeof app.class === "string" ? app.class : "",
        designProperties: dp,
        visibleTo: cvs && Array.isArray(cvs.moduleRoles) ? [...cvs.moduleRoles].sort() : [],
        visibleIf: conditionOf(cvs),
        inDataGrid: !!inGrid,
      };
    } else if (typeof node.name !== "string" && /\$/.test(type) && /Pages\$|CustomWidgets\$CustomWidget$/.test(type) && !/\$(Appearance|Content|ConditionalVisibilitySettings|ClientTemplate|Text|Translation|AttributeRef|PageParameter|LocalVariable)$/.test(type) && "appearance" in node) {
      unnamed++;
    }
    const grid = inGrid || (isWidget && DATAGRID.test(String(node.widgetId || "")));
    for (const [k, v] of Object.entries(node)) {
      if (k === "appearance" || k === "action" || (isWidget && isAction(v))) continue;
      if (Array.isArray(v) || isObj(v)) walk(v, me, isWidget ? k : `${slot}.${k}`, grid);
    }
  };
  walk(page, "page", "", false);
  // The page itself: its title, layout (inside layoutCall on 11.18), parameters, the roles that may open it and its other settings.
  if (isObj(page)) {
    const t = titleOf(typeof page.title === "string" && own?.title ? own.title : page.title), layout = page.layout ?? (isObj(page.layoutCall) ? page.layoutCall.layout : null);
    widgets["(page)"] = {
      type: "Page", parent: "", texts: t != null ? { title: t } : {},
      binds: [...new Set([...(typeof layout === "string" && layout ? [layout] : []), ...refsIn(page.parameters || [], null)])].sort(),
      action: null, actionRefs: [], events: {}, editable: "", class: "", designProperties: {}, visibleTo: Array.isArray(page.allowedRoles ?? own?.allowedRoles) ? (page.allowedRoles ?? own.allowedRoles).filter((r) => typeof r === "string").sort() : [], visibleIf: "", inDataGrid: false, settings: settingsOf(page, own),
    };
  }
  return { widgets, order, unnamed };
}

// "onChangeAction" -> "on-change action"; a pluggable widget's setting path stays as it is.
const eventName = (k) => (/^on[A-Z]\w*Action$/.test(k) ? `${k.slice(0, -6).replace(/([A-Z])/g, "-$1").toLowerCase()} action` : `${k} action`);

const fmt = (o) => (Object.keys(o).length ? Object.entries(o).map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ") : "(none)");

// a setting to compare and to show: the ids a script's read has are left out
const value = (v) => JSON.stringify(v, (k, x) => (k === "$id" ? undefined : isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const cut = (v) => { const s = value(v) ?? "nothing"; return s.length > 160 ? `${s.slice(0, 157)}...` : s; };

// Losses and moves between two extractFacts results. Each finding: { kind, widget, text }.
//   kinds: LOST, CAPTION, BINDING, ACTION (a button's action or a field event), VISIBILITY,
//   EDITABLE, ORDER, STYLE, GRID-STYLE, PAGE (one of the page's own settings)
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
    for (const [k, e] of Object.entries(b.events || {})) {
      const now = (a.events || {})[k];
      if (!now || now.action !== e.action) out.push({ kind: "ACTION", widget: name, text: `${name}: its ${eventName(k)} changed (was ${e.refs.join(", ") || "an action with no reference"}, now ${now ? now.refs.join(", ") || "an action with no reference" : "nothing"})` });
    }
    if ((b.editable || "") !== (a.editable || "")) out.push({ kind: "EDITABLE", widget: name, text: `${name}: when it can be edited changed (was "${b.editable || "default"}", now "${a.editable || "default"}")` });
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
    for (const [k, v] of Object.entries(b.settings || {})) {
      const now = a.settings?.[k];
      if (value(now) === value(v) || (Array.isArray(v) && Array.isArray(now) && v.every((x) => now.some((y) => value(x) === value(y))))) continue; // something added to a list is the edit itself
      out.push({ kind: "PAGE", widget: name, text: `the page's own ${k} was ${cut(v)}, now ${cut(now)}` });
    }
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
