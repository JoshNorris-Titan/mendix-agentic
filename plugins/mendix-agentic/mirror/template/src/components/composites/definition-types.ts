/**
 * The shape of ./definitions.ts — a pluggable widget's properties as its widget XML declares them
 * (read from the checkout's `.mpk` files by translator/widget-xml.ts, which owns the extraction).
 *
 * Erasable-only TypeScript: translator/specs.ts imports the definitions, and S7's staleness check
 * loads specs.ts with plain Node.
 */

/** One `<property>` of a widget XML. */
export interface PropertyDefinition {
  key: string;
  /**
   * The XML `type`: "textTemplate", "expression", "attribute", "association", "datasource",
   * "widgets", "action", "selection", "object", "enumeration", "boolean", "integer", "decimal",
   * "string", …
   */
  type: string;
  /** Present (true) when `isList="true"` — a list data source, or a list of objects. */
  isList?: true;
  /** The data source the property is bound to: "datasource", or "../datasource" inside an object. */
  dataSource?: string;
  /** Present (true) when the XML says `required="false"`. */
  optional?: true;
  /** The XML `defaultValue`, verbatim (a string, as the XML writes it). */
  defaultValue?: string;
  /** textTemplate: the en_US default translation — what the page compiler passes when the model has no value. */
  defaultText?: string;
  /** expression: `<returnType type>` ("Boolean", "String", …) or "assignableTo:<path>". */
  returnType?: string;
  /** enumeration: the value keys, in order. */
  enumerationValues?: string[];
  /** selection: the allowed selection types. */
  selectionTypes?: string[];
  /** association: the `selectableObjects` data source property. */
  selectableObjects?: string;
  /**
   * Present (true) when the XML says `isMetaData="true"` (the Drop-down filter's `refEntity`): the page
   * compiler passes the association's registered ID (`AssociationMetaDataProperty`), not a value.
   */
  isMetaData?: true;
  /**
   * The action property this one runs on change (). The page compiler folds that action
   * INTO this property's value and does not pass it as a prop of its own.
   */
  onChange?: string;
  /** object: the nested properties. */
  properties?: PropertyDefinition[];
}

export interface WidgetDefinition {
  /** e.g. "com.mendix.widget.web.datagrid.Datagrid". */
  id: string;
  name: string;
  /** The package version (package.xml). */
  version: string;
  /** The `.mpk` in the checkout's widgets/ folder. */
  package: string;
  /** `<systemProperty key>`s ("Label", "Visibility", "Editability", …). */
  systemProperties: string[];
  properties: PropertyDefinition[];
}
