/**
 * THE APP'S OWN TEST GROUPS — app content, not machinery. Starts empty.
 *
 * vitest.config.ts always has the suite's groups: `unit` (every `*.test.ts(x)` except
 * `*.browser.test.*`), `browser` and `browser-serial` (SPB-164). An app whose own tests need
 * another group lists it here; a group named like one of the suite's is left out. Each entry is a
 * Vitest project's settings and extends the mirror's config, e.g.
 *
 *   { test: { name: "slow", include: ["test/slow/**\/*.test.ts"], fileParallelism: false, sequence: { groupOrder: 3 } } }
 *
 * Which of the app's tests run at which size (quick, background, nightly) is test/sizes.json.
 *
 * A suite upgrade never touches this file.
 */
import type { TestProjectInlineConfiguration } from "vitest/config";

export const APP_TEST_PROJECTS: readonly Omit<TestProjectInlineConfiguration, "extends">[] = [];
