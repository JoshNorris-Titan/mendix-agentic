/**
 * The pages the suite ships for its translator and patch tests (SPB-164), in ./fixtures/. They are
 * `pg_read_page` reads of Mendix's own stock modules (Administration, FeedbackModule), pulled from a
 * real app on 11.12.2, so every app's mirror checks its engine against the same pages, whatever the
 * app holds:
 *
 *   ACCOUNT_EDIT      a pop-up form: a layout grid, a data view with a footer (Save "Success", Cancel),
 *                     a label with a class and a visibility condition, text boxes, an action button
 *                     with design properties (compound Spacing) and a visibility condition;
 *   ACCOUNT_NEW       a pop-up form: a data view inside a data view, text boxes, combo boxes, check boxes;
 *   ACCOUNT_OVERVIEW  a page header (two texts with classes), a tab container and a Data grid 2
 *                     (`dataGrid21`, 8 columns) whose column content holds buttons with design properties;
 *   POPUP_SUCCESS     a text with an option AND a two-key compound Spacing design property.
 *
 * ONE CHANGE from the pull: the four attribute-based visibility conditions of Account_Edit (on
 * Administration.Account.IsLocalUser) are written as the equivalent EXPRESSION conditions
 * (`$currentObject/IsLocalUser`, `not($currentObject/IsLocalUser)`). An attribute condition seeds only
 * when the app's own domain model has that attribute, and not every app has Administration's, so the
 * pages would seed differently from app to app. An expression condition needs no domain model.
 * The Data grid 2 and the design properties resolve against every Atlas 3 checkout (measured on the
 * four project mirrors, 11.12.2 to 11.15.0: every page seeds the same TSX and round-trips).
 */

export interface ShippedPage {
  readonly page: string;
  /** Path from the mirror's root (`cfg.uiRoot`). */
  readonly fixture: string;
}

const at = (page: string): ShippedPage => ({ page, fixture: `test/suite/S6/fixtures/${page}.json` });

export const ACCOUNT_EDIT = at("Administration.Account_Edit");
export const ACCOUNT_NEW = at("Administration.Account_New");
export const ACCOUNT_OVERVIEW = at("Administration.Account_Overview");
export const POPUP_SUCCESS = at("FeedbackModule.PopupSuccess");

export const SHIPPED: readonly ShippedPage[] = [ACCOUNT_EDIT, ACCOUNT_NEW, ACCOUNT_OVERVIEW, POPUP_SUCCESS];
