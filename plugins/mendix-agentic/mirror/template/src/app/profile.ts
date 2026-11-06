/**
 * The profile class on the Mendix page root — what makes the theme's `.profile-desktop .hide-desktop`,
 * `.profile-tablet .hide-tablet` and `.profile-phone .hide-phone` rules apply.
 *
 * HOW THE CLIENT CHOOSES (deployment/web/dist/chunks/index-*.js, read 2026-10-11 on 11.12.2; the
 * same code in 11.12.6's and 11.15.0's mendix package, SPB-135) — NOT from the window width, and it
 * never changes on resize:
 *
 *   function isPhone()  { return /Android.*Mobile|iPhone|iPod|BlackBerry|Windows.*Phone/.test(navigator.userAgent); }
 *   function isTablet() { return /iPad|Android/.test(navigator.userAgent)
 *                          || navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1; }
 *   session.startup({ …, deviceType: isPhone() ? "Phone" : isTablet() ? "Tablet" : "Desktop",
 *                     profile: getProfileFromUrl(search) /* ?profile=, default "Responsive" *\/, … })
 *   setupProfile(config) {                     // config = the server's `uiconfig` for that device
 *     const profileName = config.profile.name.toLowerCase();
 *     this.rootElement.classList.add(`profile-${profileName}`);   // rootElement = #root
 *   }
 *
 * An app usually has ONE navigation profile (Responsive), and then the server answers with the device
 * type's name: desktop, tablet or phone. The mirror assumes that case (an app with separate phone or
 * tablet profiles would name those instead). A desktop browser squeezed to 375px is still
 * `profile-desktop` (the layouts collapse the sidebar with media queries and the Scroll container's
 * own width logic, not with this class).
 * A real tablet or phone is told apart by its user agent only.
 *
 * `?device=desktop|tablet|phone` overrides the user agent so a design can be looked at as a tablet or a
 * phone from a desktop browser (a mirror-only affordance; the client has nothing like it).
 *
 * `role-<name>` (setupRoles) is not mirrored: no rule of the compiled theme targets `.role-*`.
 */
export type DeviceProfile = "desktop" | "tablet" | "phone";

export const DEVICE_PARAM = "device";

/** The client's own device test, over a user agent string and `navigator.maxTouchPoints`. */
export function profileForDevice(userAgent: string, maxTouchPoints = 0): DeviceProfile {
  if (/Android.*Mobile|iPhone|iPod|BlackBerry|Windows.*Phone/.test(userAgent)) return "phone";
  if (/iPad|Android/.test(userAgent) || (userAgent.includes("Mac") && maxTouchPoints > 1)) return "tablet";
  return "desktop";
}

/** The profile this document runs as: `?device=` if it names one, else the user agent's. */
export function currentProfile(search: string = location.search, nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator): DeviceProfile {
  const forced = new URLSearchParams(search).get(DEVICE_PARAM);
  if (forced === "desktop" || forced === "tablet" || forced === "phone") return forced;
  return profileForDevice(nav.userAgent, nav.maxTouchPoints);
}

/** Adds `profile-<name>` to the page root, as `setupProfile` does (once per document). */
export function applyProfile(root: HTMLElement, profile: DeviceProfile = currentProfile()): void {
  for (const p of ["desktop", "tablet", "phone"]) root.classList.remove(`profile-${p}`);
  root.classList.add(`profile-${profile}`);
}
