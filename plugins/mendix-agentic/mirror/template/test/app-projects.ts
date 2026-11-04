/**
 * THE APP'S OWN TEST GROUPS — app content, not machinery. Starts empty.
 *
 * vitest.config.ts always runs the suite's `unit` group (every `*.test.ts(x)` except
 * `*.browser.test.*`). An app whose own tests need other groups (browser tests that start a dev
 * server and drive Chromium, a group that must run alone) lists them here. Each entry is a Vitest
 * project's settings and extends the mirror's config, e.g.
 *
 *   { test: { name: "browser", include: ["test/**\/*.browser.test.{ts,tsx}"], maxWorkers: 3, sequence: { groupOrder: 1 } } }
 *
 * A suite upgrade never touches this file.
 */
import type { TestProjectInlineConfiguration } from "vitest/config";

export const APP_TEST_PROJECTS: readonly Omit<TestProjectInlineConfiguration, "extends">[] = [];
