// @vitest-environment node
/**
 * S5 — the banner's cached HEAD (src/app/provenance.ts → `readHeadCached`).
 *
 * The shell polls `/@mirror-app/provenance.json` every five seconds for the life of the dev server,
 * and `readHead` spawns three `git` processes — 92% of what a poll cost. Caching it is only safe if
 * the cache can be shown to (a) actually answer, and (b) notice HEAD moving. Both are asserted here
 * against a REAL throwaway repository, not a mock, because what is being trusted is git's own
 * on-disk bookkeeping.
 *
 * The app's own S5 browser test (`test/S5/app.browser.test.ts`, where it has one) separately asserts that the served provenance's `head.sha` is the
 * one an uncached `readHead` gives for the real checkout.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readHead, readHeadCached } from "../../../src/app/provenance.ts";
import { loadConfig } from "../../../src/config.ts";

const git = (dir: string, ...args: string[]): string =>
  execFileSync("git", ["-C", dir, "-c", "user.name=mirror test", "-c", "user.email=mirror@example.invalid", "-c", "commit.gpgsign=false", ...args], {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

describe("S5 — readHeadCached", () => {
  let repo: string;
  let first: string;

  beforeAll(() => {
    repo = mkdtempSync(resolve(tmpdir(), "mirror-s5-head-"));
    git(repo, "init", "--initial-branch=main");
    writeFileSync(resolve(repo, "a.txt"), "one\n");
    git(repo, "add", "a.txt");
    git(repo, "commit", "-m", "one");
    first = git(repo, "rev-parse", "HEAD");
    // A second branch at the same commit, created BEFORE anything is cached, so pointing HEAD at it
    // later touches no file but .git/HEAD itself.
    git(repo, "branch", "othr");
  }, 60_000); // four git processes: seconds on a busy machine, past the 10 s default hook bound
  afterAll(() => rmSync(repo, { recursive: true, force: true, maxRetries: 5 }));

  it("gives what readHead gives, for a repository and for the real checkout", () => {
    expect(readHeadCached(repo)).toEqual({ sha: first, branch: "main" });
    const cfg = loadConfig();
    expect(readHeadCached(cfg.checkout).sha).toBe(readHead(cfg.checkout).sha);
  });

  it("really answers from the cache: HEAD rewritten behind git's back is not re-read", () => {
    // The stamp is a size + mtime, so the rewrite is made invisible to it on purpose: same length,
    // and a whole-millisecond mtime pinned before and after (git's own mtimes carry sub-millisecond
    // fractions that utimesSync cannot reproduce — which is itself a demonstration that the stamp
    // notices a normal write).
    const headFile = resolve(repo, ".git", "HEAD");
    const pinned = new Date(Date.now() - 5_000);
    utimesSync(headFile, pinned, pinned);
    expect(readHeadCached(repo).branch).toBe("main");

    const text = readFileSync(headFile, "utf8");
    const rewritten = text.replace("refs/heads/main", "refs/heads/othr");
    expect(rewritten).toHaveLength(text.length);
    writeFileSync(headFile, rewritten);
    utimesSync(headFile, pinned, pinned);

    expect(readHead(repo).branch).toBe("othr"); // git agrees the checkout really moved
    expect(readHeadCached(repo).branch).toBe("main"); // …and the cache is what answered
  });

  it("notices a commit at once — the stamp, not the TTL, is what makes it current", () => {
    expect(readHeadCached(repo).sha).toBe(first);
    git(repo, "commit", "--allow-empty", "-m", "two");
    const after = git(repo, "rev-parse", "HEAD");
    expect(after).not.toBe(first);
    expect(readHeadCached(repo).sha).toBe(after);
  });

  it("a folder that is not a git work tree of its own says so, and keeps saying so", () => {
    const plain = mkdtempSync(resolve(tmpdir(), "mirror-s5-nogit-"));
    try {
      expect(readHeadCached(plain)).toMatchObject({ sha: null, note: expect.stringContaining("not a git work tree") });
      expect(readHeadCached(plain).sha).toBeNull();
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });
});
