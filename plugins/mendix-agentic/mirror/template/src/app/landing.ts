/**
 * WHERE `/` OPENS — the page the mirror shows when the URL names none.
 *
 * It used to be `MIRRORED_PAGES[0]`, which in the app this was built on was an attachment upload: a POPUP page,
 * rendered standalone on a grey backdrop, with no navigation around it. Opening the mirror landed
 * you there, and that is a large part of why it did not look like the app.
 *
 * Now it is the app's own answer, read from the navigation profile (src/data/home.ts): the *Home
 * page* when nobody is signed in — the login page — and the signed-in role's *Role-based home page*
 * otherwise. Where that home is a microflow, this renders the page the flow shows, recorded at
 * build time; the flow itself runs when you actually sign in, which is the exact path.
 *
 * IT FALLS BACK RATHER THAN FAILING, and says so. A home page the mirror does not have cannot be
 * rendered, so the first mirrored page is shown and the `insteadOf` names what was wanted; the
 * caller reports it, and nothing pretends the app opens where it does not. Pages the profile
 * names from outside the page modules (a login page, an admin home) ARE seeded
 * (scripts/seed-all.mjs → `EXTRA_PAGES`), so the fallback is the guard and not the normal path.
 */
import { pageFor } from "../data/home.ts";
import { SAMPLE_DATA } from "../data/dataset.ts";
import { signedIn } from "../data/signin.ts";
import { MIRRORED_PAGES, findPage } from "../pages/registry.ts";
import type { UserRole } from "../context.ts";

export interface Landing {
  /** The page to render. */
  page: string;
  /** Set when that is NOT the app's home page, and names the one the app would have opened. */
  insteadOf?: string;
}

/**
 * Where `/` opens. With no role given: the signed-in account's, else nobody's (the login page).
 *
 * The signed-out case deliberately does NOT fall back to the dataset's `defaultRole`: not being
 * signed in is a state the app has, and pretending to be a signed-in user would hide the login page
 * the whole flow starts at.
 */
export function landing(role: UserRole | undefined = signedIn()?.role): Landing {
  const wanted = pageFor(role);
  if (wanted && findPage(wanted)) return { page: wanted };
  // Signed out with no mirrored login page: show what the dataset's default role would see, so the
  // mirror is usable while the login page is not seeded, rather than showing a popup on a backdrop.
  const fallbackRole = role ?? SAMPLE_DATA.defaultRole;
  const theirs = pageFor(fallbackRole);
  const page = (theirs && findPage(theirs) ? theirs : undefined) ?? MIRRORED_PAGES[0]!.name;
  return wanted ? { page, insteadOf: wanted } : { page };
}

/** Just the page, for a caller that only needs to render one. */
export function landingPage(role?: UserRole): string {
  return landing(role).page;
}
