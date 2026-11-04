/**
 * THE MIRROR'S SIGN-INS — who you can log into the mirror as, and the fake password that lets you.
 * Read by the mirror's stand-in for the `SignIn` JavaScript action (src/flows/overrides/).
 *
 * ⚠ THE PASSWORD IS FAKE AND LOCAL-ONLY. There is no server here and nothing is authenticated:
 * `signIn` compares two strings against this file. The value below is deliberately not a password
 * shape anyone would use anywhere. **Never put a real environment's password in this file** — `ui/`
 * is a pushed GitHub repo and `fixtures/data/sample.json` is committed.
 *
 * EVERY ACCOUNT WITH A ROLE CAN SIGN IN. Nothing is special-cased and nothing is invented: the
 * list is every account (any System.User specialization) in `fixtures/data/sample.json` that holds
 * a user role, the username is the account's own `Name`, and the role is read off the account. So
 * the table cannot drift from the data, and a role with three accounts gives you three people to
 * be — which is the point: two accounts with the same role can see different data, because the
 * data follows the viewer.
 *
 * The `users` map in `sample.json` — the `$currentUser` for a page opened COLD with `?role=…`,
 * which is what every `shot` and every test uses — is left exactly as it is. Signing in overrides
 * it; it remains the answer when nobody has.
 *
 * ONE ROLE EACH. The mirror views one role at a time (DIVERGENCES C8), so an account holding two
 * would have to choose, and choosing silently is how a page ends up gated wrong with nobody the
 * wiser. Such an account is refused at module load rather than guessed at.
 */
import type { UserRole } from "../context.ts";
import { SAMPLE_DATA } from "./dataset.ts";
import { appDomain } from "./domain.ts";

/**
 * The entities whose objects are sign-ins — every entity that specializes `System.User` (directly
 * or through another specialization), wherever the app's model keeps its accounts.
 */
function userEntities(): string[] {
  const domain = appDomain();
  const isUser = (q: string, depth = 0): boolean => {
    if (q === "System.User") return true;
    const g = domain.entities.get(q)?.generalization;
    return g !== undefined && depth < 20 && isUser(g, depth + 1);
  };
  return Object.keys(SAMPLE_DATA.objects).filter((q) => q !== "System.User" && isUser(q));
}

/** One sign-in the mirror accepts. */
export interface MirrorLogin {
  /** The username typed on the app's login page — the account's own `Name`. */
  readonly username: string;
  /** Fake. See the header. */
  readonly password: string;
  /** The account's `$id` in the dataset — what `$currentUser` becomes. */
  readonly account: string;
  /** The account's single user role — what the role gates and the menu filter read. */
  readonly role: UserRole;
  /** For showing who you are, and who you could be. */
  readonly fullName: string;
}

/**
 * The one fake password, shared by every sign-in. One value, because the mirror authenticates
 * nothing and nine different fake passwords would only be nine things to look up.
 */
export const MIRROR_PASSWORD = "mirror-only-not-a-real-password";

const ROLE_OF_USER_ROLE_ID: Readonly<Record<string, UserRole>> = Object.fromEntries(
  (SAMPLE_DATA.objects["System.UserRole"] ?? []).map((r) => [r.$id, r.Name as UserRole]),
);

function build(): readonly MirrorLogin[] {
  const out: MirrorLogin[] = [];
  for (const account of userEntities().flatMap((q) => SAMPLE_DATA.objects[q] ?? [])) {
    const roleIds = (account["System.UserRoles"] as readonly string[] | undefined) ?? [];
    if (roleIds.length === 0) continue; // an account with no role cannot be signed in as
    if (roleIds.length > 1) {
      throw new Error(`accounts: ${String(account.Name)} (${account.$id}) holds ${roleIds.length} user roles; the mirror signs in as exactly one (DIVERGENCES C8)`);
    }
    const role = ROLE_OF_USER_ROLE_ID[roleIds[0]!];
    if (!role) throw new Error(`accounts: ${String(account.Name)} holds user role ${roleIds[0]}, which is not a System.UserRole in the dataset`);
    const username = String(account.Name ?? "");
    if (username === "") throw new Error(`accounts: ${account.$id} has no Name, so there is nothing to type on the login page`);
    out.push({ username, password: MIRROR_PASSWORD, account: account.$id, role, fullName: String(account.FullName ?? username) });
  }
  const seen = new Set<string>();
  for (const l of out) {
    const key = l.username.toLowerCase();
    if (seen.has(key)) throw new Error(`accounts: two accounts are named "${l.username}"; a username has to say which one you are`);
    seen.add(key);
  }
  return out;
}

/** Every sign-in the mirror accepts, in the dataset's own order. */
export const MIRROR_LOGINS: readonly MirrorLogin[] = build();

/** The sign-ins for one role — several, where several accounts hold it. */
export function loginsForRole(role: UserRole): readonly MirrorLogin[] {
  return MIRROR_LOGINS.filter((l) => l.role === role);
}

/** The sign-in for a username and password, or undefined — which is "Invalid Credentials". */
export function findLogin(username: string, password: string): MirrorLogin | undefined {
  // The runtime looks the user up by name in the database, so case follows the database: PostgreSQL
  // (every Mendix Cloud environment) matches EXACTLY, HSQLDB (local F5) ignores case. The mirror
  // follows production, so a name typed in the wrong case fails here as it does in the cloud. The
  // password is matched exactly everywhere.
  return MIRROR_LOGINS.find((l) => l.username === username && l.password === password);
}

/**
 * The sign-in for a username, WITHOUT a password — what `?user=` names (src/data/signin.ts). There
 * is no password to check: the mirror authenticates nothing, and a URL that names a person is the
 * person naming themselves. The login page still asks for one, because the login page is a mirrored
 * page of the app and must behave like it.
 */
export function loginForUsername(username: string): MirrorLogin | undefined {
  // Loose on purpose (case and surrounding spaces ignored): `?user=` is the mirror's own shortcut, typed
  // into a URL, and projects' tests rely on it. The sign-in PAGE (findLogin) matches exactly, as the cloud does.
  // An exact match first, so two accounts that differ only by case are never confused.
  const exact = MIRROR_LOGINS.find((l) => l.username === username.trim());
  if (exact) return exact;
  const name = username.trim().toLowerCase();
  return MIRROR_LOGINS.find((l) => l.username.toLowerCase() === name);
}

/** The sign-in for an account id — how a restored session knows who it is. */
export function loginForAccount(account: string): MirrorLogin | undefined {
  return MIRROR_LOGINS.find((l) => l.account === account);
}
