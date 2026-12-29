# Domain model: entities, attributes, associations, indexes

Read this when a change adds or alters an entity, attribute, association or index. Mechanics:
there is no Studio Pro skill for the domain model, so get the shapes from `ped_get_schema` every
time (`DomainModels$Entity`, `DomainModels$Attribute`, `DomainModels$Association`,
`DomainModels$Index`; constructor for adding, element for setting). This chapter holds the
starter's rules and the traps.

## How the domain model is addressed

- It is a module-level singleton. Never `ped_find_document` or `ped_create_document` it. Read and
  update it with `documentType: "DomainModels$DomainModel"` and `documentName: "<Module>"`.
- Read shallow first (`paths: ["/entities"]`, depth 1-2) to find the entity's index, then read
  that entity deeper. Indexes in paths are positions as read; re-read after any add or remove.
- **One add per array per call.** Two entities, two associations or two access rules added in
  one call land in reverse order, and a `$id(/entities/N)` in the same call resolves against the
  reversed array (seen on 11.15.0, Ameristar Orion X: associations wired to the wrong entities).
  Add one, re-read, then add the next or reference it.
- Error check after the write: `ped_check_errors` with
  `filters: {documentType: "DomainModels$DomainModel", documentNamePrefix: "<Module>"}` where the check takes `filters`,
  or `documents: [{documentType: "DomainModels$DomainModel", documentName: "<Module>"}]`
  where it takes `documents` (`expressions-and-errors.md`, *`ped_check_errors`*).

## Adding an entity (one call, then a second for details)

The entity constructor takes only name, type and enumeration for attributes. Length and
documentation are set afterwards on the element.

```json
{"documentType": "DomainModels$DomainModel", "documentName": "Main", "operations": [
  {"path": "/entities", "operation": {"type": "add", "value": {
    "$Type": "DomainModels$Entity", "name": "Order",
    "attributes": [
      {"name": "OrderNumber", "type": "String"},
      {"name": "OrderDate", "type": "DateTime"},
      {"name": "Status", "type": "Enumeration", "enumerationName": "Main.ENUM_OrderStatus"}]}}}]}
```

Then, with the new entity's index from a re-read (here 4), these two entries in the
update's `operations` array:

```json
[{"path": "/entities/4/attributes/0/type",
  "operation": {"type": "set", "value": {"$Type": "DomainModels$StringAttributeType", "length": 50}}},
 {"path": "/entities/4/documentation",
  "operation": {"type": "set", "value": "One customer order. Expected size: ~50k rows/year."}}]
```

- A String attribute defaults to length 200. Set the length on purpose.
- `systemAttributes` (owner, changedBy, createdDate, changedDate): only when the plan asks.
- Set either `generalization` or `isPersistable`, never both.

## Creating the enumeration an attribute uses

An enumeration is its own document (`Enumerations$Enumeration`), made with `ped_create_document`
before the attribute that names it. On 11.12.6 (SPB-089, `tested-limits.md`):

- **`documentContent` is marked required for every document** in the call by the tool's input schema,
  this one included, so send it: the enumeration's `$Type` and its `values`, shaped by `ped_get_schema`.
- **A value's `caption` is a plain string**, not a `Texts$Text`: a `Texts$Text` is refused with
  `{"/values/0/caption":"Expected string, got object"}`, in a reply not flagged as an error.

```json
{"documents": [{"documentType": "Enumerations$Enumeration", "moduleName": "Main",
  "documentName": "ENUM_OrderStatus", "documentContent": {"$Type": "Enumerations$Enumeration",
  "values": [{"$Type": "Enumerations$EnumerationValue", "name": "Open", "caption": "Open"}]}}]}
```

## Explicit-logic rules (the starter's, stricter than Mendix)

Mendix allows all of these. The starter does not:

| Never add | Do this instead |
|---|---|
| Attribute default values (`StoredValue.defaultValue`) | Set the value in the create flow |
| Validation rules on entities | A validation flow; see the one exception below |
| Event handlers (before/after create, commit, delete, rollback) | Call the flow explicitly where the change happens |
| Calculated attributes (`CalculatedValue`) | A stored attribute the flow keeps up to date |

When reading an existing entity, `value` absent means the default `StoredValue` with an empty
default. If you see a non-empty `defaultValue`, an `eventHandlers` entry or a `validationRules`
entry on an entity you did not plan to touch, report it; do not silently remove it.

**Business key exception.** An entity whose rows leave the app (an export, an API, a file another
system reads) gets one business key attribute with a Required and a Unique validation rule
(`DomainModels$ValidationRule` with `RequiredRuleInfo` / `UniqueRuleInfo`, `attribute` as a
qualified name). Entities that never leave the app get no business key and no rules at all.

## Associations

- `parentEntity` is the entity that holds the reference (Order in `Order_Customer`);
  `childEntity` is the one referred to. Name it `<Parent>_<Child>`. Both are `$id(/entities/N)`
  references, so add the entities first, re-read for their indexes, then add the association in
  its own call.
- The constructor's `multiplicity` description is confusing about which side is "one". After
  the write, read the association back and confirm `parent`, `child`, `type` and `owner` match
  the intent before moving on.
- Entities in two modules use `/crossAssociations` (child by qualified name). Get its schema.
  A cross association to a `System` entity keeps owner `Default` (seen on 11.15.0; any other
  owner is an error, since `System` cannot be changed).
  Remember the page rule: a page shows only its own module's data, except Core's account and
  configuration entities. A cross-module association does not change that.

### Delete behaviour is a decision, not a default

Both sides default to `DeleteMeButKeepReferences`, which can leave orphans. For every new
association, the plan states one of:

- `DeleteMeAndReferences` on the owned side: children die with the parent (order lines).
- `DeleteMeIfNoReferences` with an error message: block the delete (a customer with orders).
- Keep the default only when an orphan is genuinely fine, and say why in `documentation`.

Set it on `/associations/N/deleteBehavior` with a full `DomainModels$AssociationDeleteBehavior`.
Delete behaviour runs implicitly; the starter accepts it because the alternative is orphans.

## Indexes

Add an index when the entity is expected to pass ~10k rows and is filtered or sorted on the
attribute. Write the expected size into the entity's documentation so the reviewer can check it.

```json
{"path": "/entities/4/indexes", "operation": {"type": "add", "value": {
  "$Type": "DomainModels$Index", "attributes": [
    {"$Type": "DomainModels$IndexedAttribute", "attribute": "$id(/entities/4/attributes/2)"},
    {"$Type": "DomainModels$IndexedAttribute", "attribute": "$id(/entities/4/attributes/1)",
     "ascending": false}]}}}
```

- The schema types `attribute` as an id reference and its description says qualified name. The
  id is right: send `$id(/entities/4/attributes/1)` (seen on 11.15.0, Ameristar Orion X; a read
  shows the stored value as a GUID). Add the attributes first and re-read for their indexes.
- Associations are indexed by the database already. Do not over-index small tables.

## Account and System

Core holds one minimal Account entity that generalizes `System.User`; data links to the account,
not to `System.User` directly. See `system-module.md`.

## Traps

- Removing or renaming an entity or attribute breaks every flow, page and access rule that uses
  it. Find usages first; never remove and re-add to "rename" (identity changes).
- Deleting an entity also deletes its associations.
- Access rules live on the entity (`/entities/N/accessRules`); see `security.md`.
