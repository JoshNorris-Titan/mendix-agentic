/**
 * WHO IS SIGNED IN — the mirror's stand-in for a Mendix session.
 *
 * The app's login is a real modelled page (the login page) whose button runs `<Module>.NACT_Login`, which
 * calls the `SignIn` JavaScript action from `nanoflowcommons`. That action posts to the runtime's
 * login endpoint, and the mirror has no runtime, no server and no endpoint — so the generator
 * refuses the nanoflow and `src/flows/overrides/<Module>.NACT_Login.ts` stands in for it, calling
 * `signIn` below. Nothing is authenticated: it compares two strings against ./accounts.ts.
 *
 * WHAT SIGNING IN DECIDES. Two things that used to be picked separately, and now move together:
 * the ROLE (./session.ts → `chooseRole`, so the role gates and the menu's own filter) and
 * `$currentUser` (src/data/runtime.ts, so every `[%CurrentUser%]` XPath and every `$currentUser`
 * expression). Before this, the role came from `?role=` and the user came from the dataset's
 * `users` map; being signed in is the one thing that says both.
 *
 * `?user=<username>` SIGNS IN FROM THE URL (2026-09-18). `applyUserParam` below is called by
 * boot before anything reads who is signed in, so `/Shop/Order_Overview?user=ada.lovelace` opens that
 * page as that account — the role gates, the menu and every `$currentUser` — with no login page in
 * the way. No password: see ./accounts.ts → `loginForUsername`. The login page is untouched and
 * still works for anyone arriving without the parameter.
 *
 * A `?user=` THAT NAMES NOBODY IS LOUD, never a silent fall back to being signed out: the message
 * goes on `<html data-mirror-signin-error>`, to the console, and onto the chrome's bar.
 *
 * `?role=` STILL WINS OVER A STORED SIGN-IN, and it has to: `shot` and every test render a page as
 * a named role, and a sign-in left in sessionStorage must not change what they capture. A fresh
 * browser context has no sign-in anyway (this lives in sessionStorage), so a shot is unaffected
 * either way — but the order is explicit rather than incidental. Signing in through the login page
 * DROPS `?role=` from the URL so the two cannot then disagree. `?user=` is the one thing that
 * outranks `?role=`, because it is in the same URL and is more specific (it names a person, not a
 * kind of person) — and no `shot` or test URL has ever carried one. They disagreeing is reported as
 * a problem on the page, not resolved silently (src/data/session.ts → `chooseRole`).
 *
 * IT LIVES IN sessionStorage, like the world's committed layer (src/data/world.ts) — so it survives
 * navigating and a reload, and dies with the tab, which is what a session does. A browser that
 * refuses storage still signs in; the sign-in just does not survive the reload.
 */
import { USER_PARAM } from "../app/routes.ts";
import { findLogin, loginForAccount, loginForUsername, MIRROR_LOGINS, type MirrorLogin } from "./accounts.ts";

/** Where the signed-in account's id is kept. Beside `mirror:session`, and dropped by the same reset. */
export const SIGNIN_STORAGE_KEY = "mirror:signin";

const listeners = new Set<() => void>();

function stored(): MirrorLogin | undefined {
  try {
    const id = window.sessionStorage.getItem(SIGNIN_STORAGE_KEY);
    return id ? loginForAccount(id) : undefined;
  } catch {
    return undefined; // no sessionStorage (a private window, a sandboxed document)
  }
}

function keep(login: MirrorLogin | undefined): void {
  try {
    if (login) window.sessionStorage.setItem(SIGNIN_STORAGE_KEY, login.account);
    else window.sessionStorage.removeItem(SIGNIN_STORAGE_KEY);
  } catch {
    // no sessionStorage: the sign-in lives for this document only
  }
}

/** Read once, then held — every reader sees the same object, and a change notifies. */
let current: MirrorLogin | undefined = typeof window === "undefined" ? undefined : stored();

function announce(): void {
  for (const l of [...listeners]) l();
}

/** Who is signed in, or undefined — nobody, which is the login page. */
export function signedIn(): MirrorLogin | undefined {
  return current;
}

/**
 * Signs in, or refuses. Returns the sign-in, or undefined for "Invalid Credentials" — which is the
 * message the login nanoflow itself shows on anything but HTTP 200.
 */
export function signIn(username: string, password: string): MirrorLogin | undefined {
  const login = findLogin(username, password);
  if (!login) return undefined;
  current = login;
  keep(login);
  announce();
  return login;
}

/**
 * Signs in as an account by username, with no password — what `?user=` does. Returns the sign-in,
 * or undefined when no account is named that, which the caller must report rather than swallow.
 */
export function signInAs(username: string): MirrorLogin | undefined {
  const login = loginForUsername(username);
  if (!login) return undefined;
  if (current?.account !== login.account) {
    current = login;
    keep(login);
    announce();
  }
  return login;
}

/** What `?user=` did: who it signed in as, or why it could not. */
export interface UserParamResult {
  /** The account signed in as. */
  login?: MirrorLogin;
  /** Set when the parameter was there and named nobody — the message to show. */
  error?: string;
}

/**
 * Applies `?user=` from a URL's search string. No parameter (or an empty one) changes nothing and
 * leaves whoever is signed in signed in. Called by boot BEFORE the landing page is chosen, because
 * where `/` opens depends on who you are (src/app/landing.ts).
 */
export function applyUserParam(search: string | undefined = globalThis.location?.search): UserParamResult {
  if (!search) return {};
  const wanted = new URLSearchParams(search).get(USER_PARAM);
  if (wanted === null || wanted === "") return {};
  const login = signInAs(wanted);
  if (login) return { login };
  const names = MIRROR_LOGINS.map((l) => l.username).join(", ");
  return { error: `?${USER_PARAM}=${wanted} names no account the mirror can sign in as (${names})` };
}

/** Signs out. The caller decides where to go next (the login page). */
export function signOut(): void {
  current = undefined;
  keep(undefined);
  announce();
}

/** For `useSyncExternalStore`, and for a test's teardown. */
export function subscribeSignIn(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Drops the sign-in without touching storage — a test's reset, so one test cannot sign in another. */
export function resetSignInForTest(): void {
  current = undefined;
  announce();
}
