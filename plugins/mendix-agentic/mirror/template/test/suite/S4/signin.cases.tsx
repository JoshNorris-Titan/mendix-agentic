/**
 * S4 — SIGNING IN: who you are, and what that decides.
 *
 * The mirror's login (the app's login page and its sign-in flow override) exists so a page can be
 * looked at as a named PERSON rather than as a role with one nominated account. This file holds that
 * to its two promises, because the feature first shipped keeping neither:
 *
 *   1. the ROLE follows the account signed in as (src/data/session.ts → `chooseRole`);
 *   2. `$currentUser` follows it too (src/data/runtime.ts), so a SECOND user of a role sees their
 *      own data and not the dataset's nominated one.
 *
 * `?role=` still outranks a STORED sign-in — every `shot` and every role-pinned test depends on that
 * — and each promise below is paired with the control that proves the assertion can fail.
 *
 * Since 2026-09-18 a THIRD way in exists: `?user=<username>` in the URL signs in without the login
 * page (`applyUserParam`), so a link can hand somebody a page as a named person. It outranks
 * `?role=`, and only it does; the last describe below holds both halves of that.
 */
import { afterEach, describe, expect, it, type TestContext } from "vitest";
import { MIRROR_LOGINS, MIRROR_PASSWORD, findLogin, loginForUsername, loginsForRole } from "../../../src/data/accounts.ts";
import { createRuntime } from "../../../src/data/index.ts";
import { chooseRole, userParam, withoutRole } from "../../../src/data/session.ts";
import { applyUserParam, resetSignInForTest, signIn, signInAs, signOut, signedIn } from "../../../src/data/signin.ts";

import { notHere } from "../support/not-here.ts";
import { ROLE_A, ROLE_B, SIGNIN_NOT_HERE } from "./signin-world.ts";

// The dataset is ./signin-world.ts's (swapped in for fixtures/data/sample.json by ./signin.test.tsx):
// made-up people on this app's account entity, holding two of this app's roles. ROLE_A has three
// accounts, ROLE_B one.
const PAGE = "Sample.Page";

/** NOT RUN where the app cannot sign anybody in (no account entity, or fewer than two roles). */
function needLogins(ctx: TestContext): void {
  if (SIGNIN_NOT_HERE) notHere(ctx, SIGNIN_NOT_HERE);
}

afterEach(() => resetSignInForTest());

describe("the login set is derived from the dataset, not written down", () => {
  it("every login names a real account that holds exactly that one user role", (ctx) => {
    needLogins(ctx);
    expect(MIRROR_LOGINS.length).toBeGreaterThan(0);
    for (const l of MIRROR_LOGINS) {
      const parts = createRuntime({ page: PAGE, role: l.role, user: l.account });
      const account = parts.store.get(l.account);
      expect(account, l.username).toBeDefined();
      expect(String(parts.store.value(account!, "Name")), "the username is the account's own Name").toBe(l.username);
    }
  });

  it("more than one account holds the same role — which is the case the feature exists for", (ctx) => {
    needLogins(ctx);
    // If this ever drops to one, the promise below ($currentUser follows the account) stops being
    // observable and the test after it would pass for the wrong reason.
    expect(loginsForRole(ROLE_A).length).toBeGreaterThan(1);
    // and the login set is the synthetic one (./signin-world.ts), not the app's own sample data
    expect(MIRROR_LOGINS.map((l) => l.username)).toEqual(["ada", "abel", "anya", "bea"]);
  });

  it("the password must match, and an unknown user is refused", (ctx) => {
    needLogins(ctx);
    const l = MIRROR_LOGINS[0]!;
    expect(findLogin(l.username, MIRROR_PASSWORD)).toEqual(l);
    expect(findLogin(l.username, "wrong")).toBeUndefined();
    expect(findLogin("nobody-by-this-name", MIRROR_PASSWORD)).toBeUndefined();
  });
});

describe("1. the role follows the account", () => {
  it("signing in decides the role, and signing out gives it back", (ctx) => {
    needLogins(ctx);
    const a = loginsForRole(ROLE_A)[0]!;
    expect(signIn(a.username, MIRROR_PASSWORD)).toEqual(a);
    expect(signedIn()).toEqual(a);
    expect(chooseRole({ signedIn: signedIn() })).toMatchObject({ role: ROLE_A, from: "signed-in", account: a.account });
    signOut();
    expect(signedIn()).toBeUndefined();
    // CONTROL: with nobody signed in the same call must NOT answer "signed-in".
    expect(chooseRole({ signedIn: signedIn() }).from).not.toBe("signed-in");
  });

  it("?role= outranks the sign-in, so a shot is unaffected by one", (ctx) => {
    needLogins(ctx);
    const b = loginsForRole(ROLE_B)[0]!;
    signIn(b.username, MIRROR_PASSWORD);
    expect(chooseRole({ search: `?role=${ROLE_A}`, signedIn: signedIn() })).toMatchObject({ role: ROLE_A, from: "url" });
    // ...and carries no account, so `$currentUser` stays the dataset's one for that role.
    expect(chooseRole({ search: `?role=${ROLE_A}`, signedIn: signedIn() }).account).toBeUndefined();
    // CONTROL: without the parameter the same sign-in does decide it.
    expect(chooseRole({ search: "", signedIn: signedIn() })).toMatchObject({ role: ROLE_B, from: "signed-in" });
  });

  it("withoutRole drops only that parameter — what signing in does to the URL", () => {
    expect(withoutRole("?role=SomeRole&page=Sample.Reports")).toBe("?page=Sample.Reports");
    expect(withoutRole("?role=SomeRole")).toBe("");
    expect(withoutRole("?page=Sample.Reports")).toBe("?page=Sample.Reports");
  });
});

describe("2. $currentUser follows the account", () => {
  it("two accounts of one role signed in one after the other are two different $currentUsers", (ctx) => {
    needLogins(ctx);
    const [first, second] = loginsForRole(ROLE_A);
    expect(second, "needs two logins of one role").toBeDefined();
    // `$currentUser/Name` is the ACCOUNT's Name — the username typed on the login page.
    const userOf = (account?: string) => {
      const parts = createRuntime({ page: PAGE, role: ROLE_A, ...(account ? { user: account } : {}) });
      return parts.evaluator.evaluate({ source: "$currentUser/Name", kind: "caption", widget: { name: "t", widgetId: "t" }, scope: undefined });
    };
    expect(userOf(first!.account)).toBe(first!.username);
    expect(userOf(second!.account)).toBe(second!.username);
    // The two really are different people — otherwise the assertions above cannot fail.
    expect(first!.username).not.toBe(second!.username);
    // CONTROL: with no account the runtime falls back to the dataset's nominated account for the role — which is a
    // DIFFERENT account from at least one of the two above, so the fallback is observably not the
    // same answer as "whoever signed in".
    const nominated = userOf(undefined);
    expect([first!.username, second!.username].some((u) => u !== nominated)).toBe(true);
  });

  it("a signed-in account that is not in the sample objects is a named error, not a blank page", (ctx) => {
    needLogins(ctx);
    expect(() => createRuntime({ page: PAGE, role: ROLE_A, user: "acct-does-not-exist" })).toThrow(/signed-in account acct-does-not-exist/);
  });
});

describe("3. ?user= signs in from the URL", () => {
  it("applyUserParam signs in as the account it names, with no password", (ctx) => {
    needLogins(ctx);
    const b = loginsForRole(ROLE_B)[0]!;
    expect(applyUserParam(`?user=${b.username}`)).toEqual({ login: b });
    expect(signedIn()).toEqual(b);
    // CONTROL: the same call with no parameter must change nothing — a URL without `?user=` must
    // not sign anybody in, and must not sign anybody OUT either.
    expect(applyUserParam(`?role=${ROLE_B}`)).toEqual({});
    expect(signedIn()).toEqual(b);
  });

  it("a username that names nobody is an error, and nobody is signed in by it", () => {
    const result = applyUserParam("?user=not-an-account");
    expect(result.login).toBeUndefined();
    expect(result.error).toMatch(/names no account/);
    expect(signedIn()).toBeUndefined();
  });

  it("the username is matched the way Mendix matches it — case-insensitively, without a password", (ctx) => {
    needLogins(ctx);
    const l = MIRROR_LOGINS[0]!;
    expect(loginForUsername(l.username.toUpperCase())).toEqual(l);
    expect(signInAs(l.username.toLowerCase())).toEqual(l);
    expect(signInAs("nobody-by-this-name")).toBeUndefined();
    // CONTROL: it did not sign the failed name in over the one that worked.
    expect(signedIn()).toEqual(l);
  });

  it("userParam reads it, and an empty one is no parameter at all", () => {
    expect(userParam("?user=someone&role=SomeRole")).toBe("someone");
    expect(userParam("?user=")).toBeUndefined();
    expect(userParam("?role=SomeRole")).toBeUndefined();
  });

  it("?user= outranks ?role=, and the disagreement is reported rather than resolved silently", (ctx) => {
    needLogins(ctx);
    const b = loginsForRole(ROLE_B)[0]!;
    applyUserParam(`?user=${b.username}`);
    const search = `?user=${b.username}&role=${ROLE_A}`;
    const choice = chooseRole({ search, signedIn: signedIn() });
    expect(choice).toMatchObject({ role: ROLE_B, from: "url-user", account: b.account });
    expect(choice.problem, "the page shows it as an unresolved marker").toMatch(/disagrees/);
    // CONTROL: agreeing, there is nothing to report.
    expect(chooseRole({ search: `?user=${b.username}&role=${ROLE_B}`, signedIn: signedIn() }).problem).toBeUndefined();
    // CONTROL: `?role=` alone still wins over a sign-in that no URL asked for (the shot promise).
    expect(chooseRole({ search: `?role=${ROLE_A}`, signedIn: signedIn() })).toMatchObject({ role: ROLE_A, from: "url" });
  });

  it("an explicit role prop still beats it — every role-pinned test depends on that", (ctx) => {
    needLogins(ctx);
    const b = loginsForRole(ROLE_B)[0]!;
    applyUserParam(`?user=${b.username}`);
    expect(chooseRole({ role: ROLE_A, search: `?user=${b.username}`, signedIn: signedIn() })).toEqual({ role: ROLE_A, from: "prop" });
  });
});
