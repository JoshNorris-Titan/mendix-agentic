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
- Error check after the write: `ped_check_errors` with
  `filters: {documentType: "DomainModels$DomainModel", documentNamePrefix: "<Module>"}`.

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
  references, so the entities must already exist or be added earlier in the same call.
- The constructor's `multiplicity` description is confusing about which side is "one". After
  the write, read the association back and confirm `parent`, `child`, `type` and `owner` match
  the intent before moving on.
- Entities in two modules use `/crossAssociations` (child by qualified name). Get its schema.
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
    {"$Type": "DomainModels$IndexedAttribute", "attribute": "Main.Order.Status"},
    {"$Type": "DomainModels$IndexedAttribute", "attribute": "Main.Order.OrderDate", "ascending": false}]}}}
```

- The schema types `attribute` as an id reference but its description says qualified name. Use
  the qualified name; if the write is refused, retry with `$id(/entities/4/attributes/1)`.
- Associations are indexed by the database already. Do not over-index small tables.

## Account and System

Core holds one minimal Account entity that generalizes `System.User`; data links to the account,
not to `System.User` directly. See `system-module.md`.

## Traps

- Removing or renaming an entity or attribute breaks every flow, page and access rule that uses
  it. Find usages first; never remove and re-add to "rename" (identity changes).
- Deleting an entity also deletes its associations.
- Access rules live on the entity (`/entities/N/accessRules`); see `security.md`.
