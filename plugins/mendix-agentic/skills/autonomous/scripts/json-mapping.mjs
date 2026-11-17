// From a JSON structure's element tree, the mapping entities and the import and export mappings Studio Pro accepts
// (SPB-029). Like Studio Pro's "Map automatically": one non-persistent entity per object (and per list of plain
// values, holding a Value attribute), an attribute per field, and an association from each child entity to its
// parent. The flow that runs a mapping copies values into the app's real entities; never map onto stored ones.
//
// The rules, from Studio Pro 11.15.0's own error check on mappings built through the model service:
//   import: a list leaves out its own level (its items sit under the parent object); every object mapped
//   export: a list keeps its own level, unmapped (no entity); only the top object comes "from the parameter"
//
//   import { planMapping } from "./json-mapping.mjs";
//   const plan = planMapping(structureUnit, { module: "Shop", rootName: "Order" });
//   plan.entities, plan.associations, plan.importTree, plan.exportTree, plan.refusals
//
// The output carries no $IDs; the caller adds them when writing.

import { RESERVED } from "./json-tree.mjs";

const ATTR = { String: "DomainModels$StringAttributeType", Integer: "DomainModels$IntegerAttributeType", Long: "DomainModels$LongAttributeType",
  Decimal: "DomainModels$DecimalAttributeType", Boolean: "DomainModels$BooleanAttributeType", DateTime: "DomainModels$DateTimeAttributeType" };
const DATA = { String: "DataTypes$StringType", Integer: "DataTypes$IntegerType", Long: "DataTypes$IntegerType", Decimal: "DataTypes$DecimalType",
  Boolean: "DataTypes$BooleanType", DateTime: "DataTypes$DateTimeType" };

export function planMapping(structure, { module, rootName }) {
  const refusals = [];
  const entities = [], associations = [];
  const names = new Set();
  // a name Mendix rejects (a Java keyword or one of its own words, ignoring case) gets an underscore after it;
  // json-tree.mjs's exposed names carry Studio Pro's leading underscore, which a model name drops
  const fix = (n, dflt, lead) => {
    let name = n.replace(/^_+/, "") || dflt;
    if (!/^[A-Za-z]/.test(name)) name = `${lead}${name}`;
    name = name[0].toUpperCase() + name.slice(1);
    return RESERVED.has(name.toLowerCase()) ? `${name}_` : name;
  };
  const entityName = (n) => {
    const name = fix(n, "Item", "E");
    let out = name, i = 2;
    while (names.has(out.toLowerCase())) out = `${name}_${i++}`;
    names.add(out.toLowerCase());
    return out;
  };
  const attrName = (n, taken) => {
    const name = fix(n, "Value", "A");
    let out = name, i = 2;
    while (taken.has(out.toLowerCase())) out = `${name}_${i++}`;
    taken.add(out.toLowerCase());
    return out;
  };
  const assocNames = new Set();
  const assocName = (n) => { let out = n, i = 2; while (assocNames.has(out.toLowerCase())) out = `${n}_${i++}`; assocNames.add(out.toLowerCase()); return out; };

  // walk the structure, giving every object (and wrapper) an entity; values become attributes
  // the association between a child entity and its parent: a list item owns it (Line_Order: Line -> Order); a single
  // nested object is owned by its parent (Order_Customer: Order -> Customer). Export refuses the other way round for a
  // single object (CE0295 "Association ... is not allowed", mx check 11.15.0)
  function entityFor(el, name, parentEntity, single) {
    const ent = { name: entityName(name), attributes: [] };
    entities.push(ent);
    if (parentEntity) {
      const a = single ? { name: assocName(`${parentEntity.name}_${ent.name}`), owner: parentEntity.name, target: ent.name } : { name: assocName(`${ent.name}_${parentEntity.name}`), owner: ent.name, target: parentEntity.name };
      associations.push(a);
      ent.association = a.name;
    }
    return ent;
  }
  function plan(el, ent, kind) {
    // returns the mapping element for el (an Object or Wrapper with entity `ent`)
    const taken = new Set();
    const children = [];
    for (const c of el.children ?? []) {
      if (c.elementType === "Value") {
        if (!ATTR[c.primitiveType]) { refusals.push(`${c.path}: a field of type ${c.primitiveType} can't be mapped`); continue; }
        let a = ent.attributes.find((x) => x.path === c.path);
        if (!a) { a = { name: attrName(c.exposedName, taken), type: c.primitiveType, path: c.path }; ent.attributes.push(a); } else taken.add(a.name.toLowerCase());
        children.push(valueEl(c, `${module}.${ent.name}.${a.name}`, kind));
      } else if (c.elementType === "Object") {
        const child = ent.childOf?.[c.path] ?? entityFor(c, c.exposedName, ent, true);
        (ent.childOf ??= {})[c.path] = child;
        children.push(objectEl(c, child, `${module}.${child.association}`, kind));
      } else if (c.elementType === "Array") {
        const item = (c.children ?? [])[0];
        if (!item || item.elementType === "Array") { refusals.push(`${c.path}: a list of lists can't be mapped; map it by hand in Studio Pro`); continue; }
        const child = ent.childOf?.[item.path] ?? entityFor(item, item.exposedName, ent, false);
        (ent.childOf ??= {})[item.path] = child;
        const itemEl = objectEl(item, child, `${module}.${child.association}`, kind);
        if (kind === "import") children.push(itemEl);
        else children.push({ ...mapObj(c, kind), entity: "", association: "", children: [itemEl] });
      }
    }
    return children;
  }
  function mapObj(el, kind) {
    return { $Type: kind === "import" ? "ImportMappings$ImportObjectMappingElement" : "ExportMappings$ExportObjectMappingElement", mappingMicroflowCall: null,
      documentation: "", elementType: el.elementType, jsonPath: el.path, xmlPath: "", minOccurs: el.minOccurs, maxOccurs: el.maxOccurs, nillable: el.nillable,
      exposedName: el.exposedName,
      // import creates each object; export may not ("Export Object Mappings cannot have ObjectHandling set to
      // 'Create'", mx check 11.15.0): its items are found over their association
      ...(kind === "import" ? { objectHandling: "Create", objectHandlingBackup: "Create" } : { objectHandling: "Find", objectHandlingBackup: "Error" }),
      objectHandlingBackupAllowOverride: false, isDefaultType: false, children: [] };
  }
  function objectEl(el, ent, association, kind) {
    const o = { ...mapObj(el, kind), entity: `${module}.${ent.name}`, association };
    // a wrapper (list of plain values) maps its single (Value) child onto the entity's Value attribute
    o.children = plan(el, ent, kind);
    return o;
  }
  function valueEl(c, attribute, kind) {
    return { $Type: kind === "import" ? "ImportMappings$ImportValueMappingElement" : "ExportMappings$ExportValueMappingElement", type: { $Type: DATA[c.primitiveType] },
      documentation: "", elementType: "Value", jsonPath: c.path, xmlPath: "", minOccurs: c.minOccurs, maxOccurs: c.maxOccurs, nillable: c.nillable,
      exposedName: c.exposedName, isKey: false, isXmlAttribute: false, xmlPrimitiveType: c.primitiveType, isContent: false, attribute, converter: "",
      maxLength: c.maxLength, fractionDigits: c.fractionDigits, totalDigits: c.totalDigits, originalValue: "" };
  }

  const top = structure.elements?.[0];
  if (!top) return { entities, associations, importTree: null, exportTree: null, refusals: ["the structure has no fields"] };
  if (top.elementType !== "Object") return { entities, associations, importTree: null, exportTree: null, refusals: ["a structure whose top is a list can't be mapped by this command yet; map it by hand in Studio Pro"] };
  const rootEnt = entityFor(top, rootName, null);
  // both mappings share the entities: the second walk finds them again by JSON path (childOf)
  const build = (kind) => {
    const root = { ...mapObj(top, kind), entity: `${module}.${rootEnt.name}`, association: "" };
    if (kind === "export") Object.assign(root, { objectHandling: "Parameter", objectHandlingBackup: "Error" });
    root.children = plan(top, rootEnt, kind);
    return root;
  };
  const importTree = build("import");
  const exportTree = build("export");
  for (const e of entities) { delete e.childOf; delete e.association; for (const a of e.attributes) delete a.path; }
  return { entities, associations, importTree, exportTree, refusals: [...new Set(refusals)] };
}

// the domain model elements for a plan, ready for createElement (the caller gives each a fresh $ID)
export function entityElement(ent, { x, y }) {
  return { $Type: "DomainModels$Entity", name: ent.name, documentation: "", image: "", exportLevel: "Hidden",
    location: { x, y }, validationRules: [], eventHandlers: [], indexes: [], accessRules: [],
    generalization: { $Type: "DomainModels$NoGeneralization", hasChangedDate: false, hasCreatedDate: false, hasOwner: false, hasChangedBy: false, persistable: false },
    attributes: ent.attributes.map((a) => ({ $Type: "DomainModels$Attribute", name: a.name, documentation: "", exportLevel: "Hidden",
      type: a.type === "String" ? { $Type: ATTR.String, length: 0 } : a.type === "DateTime" ? { $Type: ATTR.DateTime, localizeDate: true } : { $Type: ATTR[a.type] },
      value: { $Type: "DomainModels$StoredValue", defaultValue: a.type === "Boolean" ? "false" : "" } })) };
}
export function associationElement(assoc, ownerId, targetId) {
  return { $Type: "DomainModels$Association", name: assoc.name, documentation: "", exportLevel: "Hidden", type: "Reference", owner: "Default",
    storageFormat: "Column", parent: ownerId, child: targetId, parentConnection: { x: 50, y: 0 }, childConnection: { x: 50, y: 100 },
    deleteBehavior: { $Type: "DomainModels$AssociationDeleteBehavior", parentErrorMessage: null, childErrorMessage: null, parentDeleteBehavior: "DeleteMeButKeepReferences", childDeleteBehavior: "DeleteMeButKeepReferences" } };
}
