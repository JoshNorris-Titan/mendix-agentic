/**
 * `npm run seed:check [-- <Page>… | --all]` — is a page's TSX still BYTE-identical to
 * `seed(fixtures/model/<Page>.json)`?
 *
 * The check is GENERAL: any page in `src/pages/registry.ts`, or every page with `--all`. With no
 * argument it still looks at the four M3 pilots (`SEEDED_PAGES`), so existing usage is unchanged.
 * `npm run seed:all` runs the same comparison as its clobber guard, and `npm run sync` reports it
 * as "pending local work".
 *
 * This was `test/S9/pages.test.ts`'s first assertion until M5 **P2 step 8**. §3e: that test made a
 * design edit to a pilot turn three S9 tests red plus the `reconcile` step, so `verify` was red for
 * the whole duration of a Gate 3 iteration — which is exactly when a pilot's TSX is *supposed* to
 * be ahead of its fixture. S9 now asserts **emit identity** (the property that guarantees
 * portability: `emit(the page file, its sidecar)` reproduces the fixture, key order included), and
 * byte identity lives here, **non-gating**: `verify` does not run it.
 *
 * Use it to answer "is this page still verbatim seed output, or has someone edited it?" — after a
 * fixture pull, before re-seeding, or when a port has landed and the page should be re-seeded.
 * Mirror-only props (translator/patch/edit.ts → MIRROR_ONLY_PROPS: PopupLayout's pop-up settings,
 * DIVERGENCES C14/E2) are stripped before comparing, exactly as `patch`, `port` and `reconcile` do.
 *
 * Exit: 0 every page verbatim · 1 a page has been edited (it says which lines) · 2 usage.
 */
import { runSeedCheck } from "../translator/cli.ts";

process.exitCode = await runSeedCheck(process.argv.slice(2));
