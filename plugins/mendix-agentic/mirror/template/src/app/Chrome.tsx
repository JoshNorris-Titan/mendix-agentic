/**
 * THE MIRROR'S CHROME — its provenance, its behaviour counts and its controls, rendered INSIDE the
 * app's own document (`/`) instead of in a shell around an iframe.
 *
 * WHY THERE IS NO SHELL ANY MORE (2026-09-17, Josh: "I want everything to exist in the app frame,
 * completely do away with the shell chrome"). The old `Shell.tsx` put the mirror's controls in one
 * document and the page in an iframe inside it. That iframe bought two things, and here is what
 * happened to each:
 *
 *   ISOLATION — the chrome could not style the page and the theme could not style the chrome. Kept,
 *   by a different means: this renders into a SHADOW ROOT (`attachShadow`), so the theme's 1.1 MB of
 *   rules cannot reach in and nothing here leaks out. That mattered more than the iframe did.
 *
 *   A VIEWPORT OF ITS OWN — the width switcher (1280/768/390) gave the page a real viewport, so the
 *   theme's media queries answered for real. NOT kept: one document has one viewport. The width
 *   buttons are gone; resize the window, which is more faithful than a fake viewport ever was.
 *   `shot` and `diff` are unaffected — Playwright sets the viewport itself, so the full width × role
 *   matrix still runs exactly as before.
 *
 * IT IS NEVER IN THE PAGE ALONE. `?render=` boots the page document with no chrome at all, and that
 * is what `shot`, `diff` and every baseline in `baselines/` capture. This component is only mounted
 * for a page's own URL (`/Shop/Order_Overview`, see ./boot.tsx), so nothing here can move a pixel of a screenshot. test/S5 holds
 * that: `?render=` must contain zero mirror nodes.
 *
 * THE BEHAVIOUR STRIP IS ALWAYS VISIBLE, and that is deliberate (M5 plan R2, carried over from the
 * old shell): the dangerous failure is not a loud stub but a plausible wrong number, so how many
 * flows ran and how many did NOT stays on screen rather than behind a click. Everything else — the
 * provenance fields, the page list — folds away.
 *
 * THE BAR STARTS FOLDED into a pill (2026-10-11): open, it covered the bottom of every page. The pill
 * keeps the count of stubs that did not run, so the dangerous number is still on screen. Opening it
 * is remembered for the tab (sessionStorage, CHROME_OPEN_KEY); `?chrome=open` opens it for one load.
 */
import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import sampleJson from "../../fixtures/data/sample.json";
import { casesFor, type RoleDefaults } from "./matrix.ts";
import { findPage, MIRRORED_PAGES } from "../pages/registry.ts";
import { pageFor, targetFor } from "../data/home.ts";
import { documentWorld } from "../data/world.ts";
import { subscribeNavigation } from "../data/navigation.ts";
import { MIRROR_LOGINS } from "../data/accounts.ts";
import { signedIn, signOut, subscribeSignIn } from "../data/signin.ts";
import type { Provenance } from "./provenance.ts";
import { PAGE_PARAM, pageFromUrl, PROVENANCE_URL, RENDER_PARAM, SESSION_STORAGE_KEY, urlForPage, USER_PARAM } from "./routes.ts";
import { SIGNIN_STORAGE_KEY } from "../data/signin.ts";

// ------------------------------------------------------------------------------------ styling
//
// Inline styles and one <style> in the shadow root. Mirror chrome, never app styling: nothing here
// is a claim about how the app looks, and the theme cannot reach it.

const FONT = "13px/18px system-ui, -apple-system, 'Segoe UI', sans-serif";

const SHADOW_CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font: ${FONT}; }
  a { color: #58a6ff; }
  select, button { font: ${FONT}; }
`;

const S = {
  // `pointerEvents: auto` takes the pointer back for the bar itself — the HOST is transparent to it
  // (see chromeHost), so the chrome cannot swallow a click meant for the page.
  bar: { pointerEvents: "auto", position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 2147483000, background: "#1f2328", color: "#e6edf3", borderTop: "1px solid #30363d", boxShadow: "0 -2px 10px rgba(0,0,0,.25)" },
  row: { display: "flex", flexWrap: "wrap", gap: "4px 14px", alignItems: "center", padding: "5px 12px" },
  behaviour: { background: "#2b2a20" },
  label: { color: "#9da7b3" },
  hint: { color: "#9da7b3", fontSize: "12px" },
  mono: { fontFamily: "ui-monospace, Consolas, monospace", fontSize: "12px" },
  spacer: { flex: "1 1 auto" },
  details: { padding: "0 12px 8px", display: "flex", flexWrap: "wrap", gap: "4px 16px", alignItems: "baseline", borderTop: "1px solid #30363d" },
  button: { padding: "2px 9px", border: "1px solid #444c56", borderRadius: "6px", background: "#2d333b", color: "#e6edf3", cursor: "pointer" },
  collapsed: { left: "auto", right: "8px", bottom: "8px", border: "1px solid #30363d", borderRadius: "6px", padding: "4px", background: "transparent", boxShadow: "none" },
} satisfies Record<string, CSSProperties>;

/** sessionStorage key: the bar was opened in this tab. */
export const CHROME_OPEN_KEY = "mirror:chrome-open";

/** Whether this load opens the bar: `?chrome=open`, or it was left open in this tab. */
function chromeWantedOpen(): boolean {
  if (new URLSearchParams(location.search).get("chrome") === "open") return true;
  try {
    return sessionStorage.getItem(CHROME_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

const DATASET = sampleJson as unknown as RoleDefaults;

const STATUS_COLORS: Record<string, string> = { PASS: "#3fb950", CHANGED: "#d29922", FAIL: "#f85149", ERROR: "#f85149" };
const local = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("sv-SE") : "—");

// ---------------------------------------------------------------------------------- provenance

function useProvenance(): { data: Provenance | null; error: string | null } {
  const [data, setData] = useState<Provenance | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(PROVENANCE_URL, { cache: "no-store" });
        if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
        const p = (await res.json()) as Provenance;
        if (alive) {
          setData(p);
          setError(null);
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void load();
    // Five seconds, on purpose: an SCSS edit or an F5 must show in the banner while you are still
    // looking at it. A poll is ~55 ms of server work (src/app/provenance.ts → WHAT A POLL COSTS),
    // so the interval is cheap; if it stops being cheap, fix the cost, not the interval.
    const timer = setInterval(load, 5000);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, []);
  return { data, error };
}

/** The one-word verdict that decides whether the provenance panel demands to be opened. */
function provenanceLevel(p: Provenance | null): { text: string; color: string } {
  if (!p) return { text: "loading…", color: "#9da7b3" };
  if (!p.mendix.ok) return { text: "MENDIX MISMATCH", color: STATUS_COLORS.ERROR! };
  if (p.cssVerify.status === "FAIL" || p.cssVerify.status === "ERROR") return { text: `css:verify ${p.cssVerify.status}`, color: STATUS_COLORS.ERROR! };
  if (p.cssVerify.status === "CHANGED") return { text: "SCSS EDITED", color: STATUS_COLORS.CHANGED! };
  if (p.stale.error) return { text: "STALE ERROR", color: STATUS_COLORS.ERROR! };
  if (!p.stale.inSync) return { text: "FIXTURES STALE", color: STATUS_COLORS.CHANGED! };
  // NOT p.gates.stale: that flag only says compiled files have CHANGED since the table was built,
  // which is true after any F5 and usually means no gate moved at all. `npm run sync` rebuilds the
  // table and compares the gates themselves; this cannot, so it must not cry stale.
  return { text: "current with the build", color: STATUS_COLORS.PASS! };
}

// --------------------------------------------------------------------------------- the world

/** The world's status, re-read on every session change. */
function useWorldStatus(): ReturnType<NonNullable<ReturnType<typeof documentWorld>>["status"]> | null {
  const world = documentWorld();
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!world) return () => undefined;
      const a = world.subscribe(listener);
      const b = world.effects.subscribe(listener);
      return () => {
        a();
        b();
      };
    },
    [world],
  );
  const version = useSyncExternalStore(subscribe, () => (world ? world.status().version + world.effects.entries().length : 0), () => 0);
  // `version` is only the trigger; the status is read fresh so every field is current.
  void version;
  return world ? world.status() : null;
}

function useSignedIn(): ReturnType<typeof signedIn> {
  return useSyncExternalStore(subscribeSignIn, signedIn, () => undefined);
}

// ------------------------------------------------------------------------------------- chrome

export function Chrome(): ReactNode {
  const { data: p, error } = useProvenance();
  const status = useWorldStatus();
  const who = useSignedIn();
  const [open, setOpen] = useState(false);
  // Collapsed, the bar is a single line you can push out of the way — because it overlays the page
  // rather than pushing it up, the bottom rows of a long page are behind it until you do.
  // COLLAPSED BY DEFAULT (2026-10-11): the full bar covered 90-280px of the page's bottom and got in
  // the way of looking at it. The pill still carries the one number that must not hide, the count of
  // stubs that did not run. Opening it is remembered for the tab (sessionStorage), so a reload keeps
  // it open; `?chrome=open` opens it for that load. `?render=` has no chrome at all.
  const [collapsed, setCollapsedState] = useState(() => !chromeWantedOpen());
  const setCollapsed = (v: boolean): void => {
    setCollapsedState(v);
    try {
      if (v) sessionStorage.removeItem(CHROME_OPEN_KEY);
      else sessionStorage.setItem(CHROME_OPEN_KEY, "1");
    } catch {
      /* no storage: the choice lasts until the next load */
    }
  };
  // Reported by boot (src/app/boot.tsx) when `?user=` named nobody, or the path named no page.
  const signInError = typeof document === "undefined" ? undefined : (document.documentElement.dataset.mirrorSignInError ?? document.documentElement.dataset.mirrorUrlError);
  const level = provenanceLevel(p);
  const flows = status?.flows;
  const stubs = flows?.stub ?? 0;
  // Which page is on screen — re-read whenever the document navigates (a pushState fires no event,
  // so ./navigation.ts announces instead).
  const current = useSyncExternalStore(
    subscribeNavigation,
    () => pageFromUrl(PAGE_PARAM, location.pathname, location.search) ?? "",
    () => "",
  );

  // A page is a PATH now (/Shop/Order_Overview, src/app/routes.ts), so this assigns a whole URL rather
  // than a search string. It still RELOADS, as it always did: the picker is the way to open a page
  // cold, and the app's own menu is the way to navigate in place.
  const goto = (name: string, search: string = location.search) => {
    const q = new URLSearchParams(search);
    q.delete("case");
    location.assign(urlForPage(name, PAGE_PARAM, q.toString()));
  };

  /**
   * Signing in as somebody from the bar: put `?user=` in the URL and reload, which is exactly what
   * typing that URL does (src/data/signin.ts → `applyUserParam`). So the control and the link are
   * one mechanism, and what the bar shows is always something you can copy out and share.
   */
  const signInAsFromUrl = (username: string) => {
    const q = new URLSearchParams(location.search);
    if (username === "") q.delete(USER_PARAM);
    else q.set(USER_PARAM, username);
    // A `?role=` left over from a shot URL would be a second answer to the same question — and
    // `?user=` outranking it is exactly the disagreement chooseRole marks on the page.
    q.delete("role");
    // WHICH PAGE you land on. Normally: the one you are looking at, as this person — that is what
    // the parameter means everywhere else. The exception is the LOGIN PAGE, where picking somebody
    // is signing in, and the app's answer to signing in is that role's home page. Staying would
    // leave you signed in and staring at a login form.
    const role = MIRROR_LOGINS.find((l) => l.username === username)?.role;
    const signedOutHome = targetFor(undefined);
    const onLogin = signedOutHome !== null && "page" in signedOutHome && signedOutHome.page === current;
    const home = role !== undefined && onLogin ? pageFor(role) : null;
    if (home && findPage(home)) {
      q.delete("case");
      location.assign(urlForPage(home, PAGE_PARAM, q.toString()));
      return;
    }
    location.assign(`${location.pathname}${q.toString() ? `?${q.toString()}` : ""}`);
  };

  /**
   * Signing out from the chrome does WHAT THE APP'S OWN SIGN OUT DOES: ends the session and goes to
   * the navigation profile's home page (`Pages$SignOutClientAction`, src/data/runtime.ts → the same
   * `targetFor(undefined)`). Dropping the sign-in alone left you looking at a role-gated page as
   * nobody, and a reload kept you there because the page is pinned in the URL — two sign-out buttons in one
   * document behaving differently, when the whole point of the chrome's is to reach the app's.
   */
  const signOutAndLeave = () => {
    signOut();
    // `?user=` has to go with the session. It signs you in on every load (src/data/signin.ts), so
    // leaving it in the URL would sign you straight back in on the next reload — a sign-out button
    // that un-does itself the moment you press F5.
    const q = new URLSearchParams(location.search);
    q.delete(USER_PARAM);
    const home = targetFor(undefined);
    if (home && "page" in home && findPage(home.page)) goto(home.page, q.toString());
    else location.assign(`${location.pathname}${q.toString() ? `?${q.toString()}` : ""}`);
  };

  // A page its openers open more than one way (src/data/cases.ts) — Shop.Order_NewEdit for an
  // existing order or a new one. Which one is a page PARAMETER question, not a navigation one,
  // so it reloads rather than navigating: the runtime reads `?case=` when it builds.
  const cases = casesFor(current, DATASET);
  const currentCase = new URLSearchParams(location.search).get("case") ?? "";
  const pickCase = (value: string) => {
    const q = new URLSearchParams(location.search);
    if (value === "") q.delete("case");
    else q.set("case", value);
    location.search = `?${q.toString()}`;
  };

  const reset = () => {
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      sessionStorage.removeItem(SIGNIN_STORAGE_KEY);
    } catch {
      // no sessionStorage: the reload drops the session anyway
    }
    location.reload();
  };

  if (collapsed) {
    return (
      <div style={{ ...S.bar, ...S.collapsed }} data-mirror-chrome="bar" data-mirror-chrome-collapsed="true">
        <button type="button" style={S.button} data-mirror-chrome="expand" onClick={() => setCollapsed(false)} title="show the mirror's controls">
          {`▲ mirror${stubs > 0 ? ` · ${stubs} stub(s) did not run` : ""}`}
        </button>
      </div>
    );
  }

  return (
    <div style={S.bar} data-mirror-chrome="bar">
      {/* ALWAYS ON SCREEN — see the header. */}
      <div style={{ ...S.row, ...S.behaviour }} data-mirror-chrome="behaviour">
        <strong style={{ color: "#d29922" }}>Behaviour is simulated</strong>
        <span style={S.hint} data-mirror-chrome="behaviour-flows">
          {flows ? `${flows.registered} flows generated from the model · this page ran ${flows.generated} generated, ${flows.override} override, ${flows.binding} bound` : "—"}
        </span>
        <span data-mirror-chrome="behaviour-stubs">
          {stubs === 0 ? <span style={S.hint}>no stub ran</span> : <strong style={{ color: "#f85149" }}>{`${stubs} call(s) did not run — each is an unresolved marker on the page`}</strong>}
        </span>
        <span style={S.spacer} />
        <span style={S.hint}>It is not the app: no runtime, no server, no entity access, no real data.</span>
      </div>

      <div style={S.row} data-mirror-chrome="controls">
        <span style={S.label}>signed in</span>
        <span data-mirror-chrome="signed-in">{who ? `${who.fullName} (${who.role})` : "nobody"}</span>
        <select value={who?.username ?? ""} style={{ maxWidth: "14em" }} data-mirror-chrome="sign-in-as" title="?user= in the URL — sign in as this account" onChange={(e) => signInAsFromUrl(e.target.value)}>
          <option value="">nobody (the login page)</option>
          {MIRROR_LOGINS.map((l) => (
            <option key={l.account} value={l.username}>
              {`${l.username} — ${l.fullName} (${l.role})`}
            </option>
          ))}
        </select>
        {who ? (
          <button type="button" style={S.button} data-mirror-chrome="sign-out" onClick={signOutAndLeave}>
            sign out
          </button>
        ) : null}
        {signInError ? (
          <strong style={{ color: "#f85149" }} data-mirror-chrome="sign-in-error">
            {signInError}
          </strong>
        ) : null}

        <span style={S.label}>page</span>
        <select value={current} style={{ maxWidth: "22em" }} data-mirror-chrome="page" onChange={(e) => goto(e.target.value)}>
          {MIRRORED_PAGES.map((x) => (
            <option key={x.name} value={x.name}>
              {x.name}
            </option>
          ))}
        </select>
        <span style={S.hint}>the app&rsquo;s own menu navigates; this reaches the {MIRRORED_PAGES.length} pages it does not</span>

        {cases.length > 0 ? (
          <>
            <span style={S.label}>opened for</span>
            <select value={currentCase} data-mirror-chrome="case" onChange={(e) => pickCase(e.target.value)}>
              <option value="">default case</option>
              {cases.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </>
        ) : null}

        <span style={S.spacer} />

        <span style={S.label}>session</span>
        <span style={S.hint} data-mirror-chrome="session">
          {status ? `${status.committed} committed · ${status.uncommitted} uncommitted` : "—"}
        </span>
        <button type="button" style={S.button} data-mirror-chrome="reset" onClick={reset}>
          reset
        </button>
        <a href={`/?${RENDER_PARAM}=${encodeURIComponent(current)}`} style={S.hint} data-mirror-chrome="alone">
          open the page alone
        </a>
        <button type="button" style={{ ...S.button, color: level.color }} data-mirror-chrome="provenance-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {level.text}
        </button>
        <button type="button" style={S.button} data-mirror-chrome="collapse" title="get out of the way of the page" onClick={() => setCollapsed(true)}>
          {"▼"}
        </button>
      </div>

      {open ? (
        <div style={S.details} data-mirror-chrome="provenance">
          <span style={{ width: "100%", ...S.hint }}>Styling and proposed structure only — never evidence about behaviour. Nothing here was read from a running app.</span>
          {error ? <span style={{ color: STATUS_COLORS.ERROR }}>{`provenance unavailable: ${error}`}</span> : null}
          {p ? (
            <>
              <span data-mirror-chrome="checkout">
                <span style={S.label}>checkout </span>
                <span style={S.mono}>{p.checkout.path}</span> ({p.checkout.instance})
              </span>
              <span data-mirror-chrome="mendix">
                <span style={S.label}>Mendix </span>
                {p.mendix.ok ? p.mendix.pinned : <strong style={{ color: STATUS_COLORS.ERROR }}>{p.mendix.message}</strong>}
              </span>
              <span data-mirror-chrome="head">
                <span style={S.label}>HEAD </span>
                <span style={S.mono}>{p.head.sha ? `${p.head.sha.slice(0, 8)}${p.head.branch ? ` (${p.head.branch})` : ""}` : `— ${p.head.note ?? ""}`}</span>
              </span>
              <span data-mirror-chrome="compiled-css">
                <span style={S.label}>Studio Pro compiled CSS </span>
                {p.compiledCss ? local(p.compiledCss.mtime) : "missing"}
              </span>
              <span title={p.cssVerify.message} data-mirror-chrome="css-verify">
                <span style={S.label}>css:verify </span>
                <strong style={{ color: STATUS_COLORS[p.cssVerify.status] ?? "#e6edf3" }}>{p.cssVerify.status}</strong>
              </span>
              <span data-mirror-chrome="gates">
                <span style={S.label}>role gates </span>
                {p.gates.stale
                  ? `${p.gates.changed.length + p.gates.added.length + p.gates.removed.length} compiled file(s) changed since the table was built — whether any GATE moved is what \`npm run sync\` answers`
                  : `current with the last build (${local(p.gates.newestCompiled)})`}
              </span>
              <span data-mirror-chrome="stale">
                <span style={S.label}>fixtures vs build </span>
                {p.stale.error ? (
                  <strong style={{ color: STATUS_COLORS.ERROR }}>{`ERROR — ${p.stale.error}`}</strong>
                ) : p.stale.inSync ? (
                  `in sync (${p.stale.pages.length} pages)`
                ) : (
                  <strong style={{ color: STATUS_COLORS.CHANGED }}>
                    {`STALE — ${p.stale.pages
                      .filter((x) => x.status !== "in-sync")
                      .map((x) => `${x.page}: ${x.status === "differs" ? `${x.widgets.length} widget(s) differ, older side: ${x.older}` : "cannot check"}`)
                      .join("; ")}`}
                  </strong>
                )}
              </span>
              {p.stale.pages.some((x) => x.widgets.length > 0) ? (
                <span style={{ width: "100%" }} data-mirror-chrome="stale-widgets">
                  <span style={S.label}>compiled page &ne; fixture: </span>
                  {p.stale.pages.flatMap((x) =>
                    x.widgets.map((w) => (
                      <span key={`${x.page}/${w.widget}`} style={{ ...S.mono, marginRight: "12px" }}>
                        {`${x.page} › ${w.widget} ${w.kind === "class" ? [...(w.added ?? []).map((c) => `+${c}`), ...(w.removed ?? []).map((c) => `−${c}`)].join(" ") : w.kind}`}
                      </span>
                    )),
                  )}
                </span>
              ) : null}
              {p.cssVerify.changed.length > 0 ? (
                <span style={{ width: "100%" }} data-mirror-chrome="scss-changed">
                  <span style={S.label}>SCSS edited since Studio Pro last compiled: </span>
                  {p.cssVerify.changed.map((c) => (
                    <span key={c.path} style={{ ...S.mono, marginRight: "12px" }}>
                      {c.path}
                    </span>
                  ))}
                </span>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Mounts the chrome in a shadow root of its own, below the page. Returns the host, so a test can
 * take it away again.
 */
export function chromeHost(): HTMLElement {
  const host = document.createElement("div");
  host.id = "mirror-chrome";
  // NOTHING IS RESERVED ON THE PAGE. The bar overlays, like a browser's own dev bar, so the page's
  // layout at `/` is the layout the Mendix app has — Josh, 2026-09-17: "just make this look the same
  // as what the mendix app would look like". An earlier cut padded the body by the bar's height,
  // which shortened every full-height layout by exactly that much; S5 now asserts there is no such
  // difference left. The bar collapses instead, for the rows it covers.
  // The page is the document; the chrome is furniture beside it. `all: initial` on :host plus the
  // shadow boundary is what keeps the theme out and this in.
  // THE HOST IS TRANSPARENT TO THE POINTER. It is a block element at the end of <body>, and with
  // the bar inside it fixed, it otherwise sits over the page and eats clicks meant for it — the
  // profile menu's Sign Out went that way. The bar takes the pointer back for itself (S.bar).
  host.style.pointerEvents = "none";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = SHADOW_CSS;
  shadow.append(style);
  const mount = document.createElement("div");
  shadow.append(mount);
  document.body.append(host);
  return mount;
}
