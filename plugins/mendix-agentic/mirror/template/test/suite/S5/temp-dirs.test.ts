// @vitest-environment node
/**
 * Temporary folders the tests make are removed again (the Gate 3 finding, 2026-09-13: S7's
 * `tempDir` never cleaned up, and 364 `mirror-s7-*` folders had piled up in %TEMP%). S7's helper (test/suite/S7/helpers.ts)
 * registers an afterAll per test file; `removeTempDirs` is what it runs.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { removeTempDirs, tempDir } from "../S7/helpers.ts";

describe("S7's tempDir", () => {
  it("is removed by removeTempDirs (the afterAll every importing test file runs)", () => {
    const a = tempDir("cleanup-a");
    const b = tempDir("cleanup-b");
    expect([existsSync(a), existsSync(b)]).toEqual([true, true]);
    removeTempDirs();
    expect([existsSync(a), existsSync(b)]).toEqual([false, false]);
    removeTempDirs(); // nothing left: a no-op
  });
});
