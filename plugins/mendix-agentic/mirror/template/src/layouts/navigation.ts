/**
 * The *Responsive* navigation profile's menu, as the app's top-bar layout shows it. APP CONTENT;
 * starts empty.
 *
 * Captions, icons and actions come from the model's Navigation$NavigationDocument; `allowedRoles`
 * is compiled-only, copied from the compiled layout (`deployment/web/layouts/<Layout>.js` →
 * `menuBar…menu[i].action.config.allowedRoles`; absent when the compiled action carries none). An
 * app transcribes its menu by hand and can hold it to the compiled layout with a test; generating
 * this list from the build is open work (mirror-template/EXTRACTION.md → "Remaining work").
 *
 *   { caption: "Home", icon: "Atlas_Core.Atlas.home", action: { model: page("Shop.Home"), allowedRoles: ["User"] } },
 */
import type { MenuItem } from "./MenuBar.tsx";

export const RESPONSIVE_MENU: readonly MenuItem[] = [];
