/**
 * THE APP'S OWN PAGE LISTS — app content, not machinery. Starts empty; a suite upgrade never
 * touches this file. The engine reads them through translator/patch/pages.ts and translator/corpus.ts.
 *
 *   SEEDED_PAGES     pages whose `src/pages/*.tsx` is `seed(fixtures/model/<Page>.json)` placed verbatim
 *                    (the app's seeded pilot pages; `npm run seed:check` looks at them by default).
 *   HAND_BUILT_PAGES pages `npm run seed:all` must NOT write, each with why it is hand-built
 *                    (e.g. a mirror-only popup width). Each is also in src/pages/materialized.ts.
 *   CORPUS_EXCLUDED  files under fixtures/roundtrip/ that are not widget JSON (a Gate 3 edit whose
 *                    before-value is a scalar), by path, with the reason, so the round trip skips
 *                    them by name instead of failing.
 */
export const SEEDED_PAGES: readonly string[] = [];

export const HAND_BUILT_PAGES: Readonly<Record<string, string>> = {};

export const CORPUS_EXCLUDED: Readonly<Record<string, string>> = {};
