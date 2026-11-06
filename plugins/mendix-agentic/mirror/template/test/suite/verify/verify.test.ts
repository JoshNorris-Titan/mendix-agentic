/**
 * scripts/verify.mjs — the mirror's three sizes of check (SPB-164): the paths, the size lists, the test-step
 * verdict (NOT RUN is never a pass), the result file and `--status`. Runs on fakes: nothing here starts Vitest,
 * npm or a browser, and nothing reads the app.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  classifyDiffReference,
  classifyReconcile,
  classifyTests,
  PATHS,
  PATH_NAMES,
  planVerify,
  readStatus,
  resolveSizes,
  resultFile,
  runVerify,
  STEPS,
  stepsFor,
} from "../../../scripts/verify.mjs";

const UI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const temps: string[] = [];
afterAll(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

function mirror(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "verify-test-"));
  temps.push(root);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}
const sizes = (q: string[] = [], b: string[] = [], n: string[] = []) => JSON.stringify({ quick: q, background: b, nightly: n });

type Step = { id: string; name: string; size?: string; files?: string[] };
const ids = (steps: Step[]) => steps.map((s) => s.id);

describe("the paths", () => {
  it("check is the quick path, gate adds the background steps, nightly the long ones", () => {
    expect(ids(PATHS.check)).toEqual(["sizes", "typecheck", "css:verify", "flows:check", "tests:quick", "diff:touched"]);
    expect(ids(PATHS.gate)).toEqual(["sizes", "typecheck", "css:verify", "flows:check", "tests:quick", "lint", "reconcile", "tests:background", "diff:reference"]);
    expect(ids(PATHS.nightly)).toEqual(["sizes", "roundtrip", "tests:nightly", "oracle"]);
    expect(PATH_NAMES).toEqual(["check", "gate", "nightly", "verify"]);
    expect(stepsFor("verify")).toBe(STEPS);
    expect(() => stepsFor("everything")).toThrow(/unknown path/);
  });

  it("verify is every step of the three except the page-named diff and the oracle", () => {
    const union = new Set([...PATHS.check, ...PATHS.gate, ...PATHS.nightly].map((s: Step) => s.id));
    union.delete("diff:touched");
    union.delete("oracle");
    expect(new Set(ids(STEPS))).toEqual(union);
  });

  it("a step above the milestone is NOT YET, never silently skipped", () => {
    const plan = planVerify("M1", PATHS.gate);
    expect(plan.find((s: { id: string }) => s.id === "lint").inScope).toBe(false);
    expect(plan.find((s: { id: string }) => s.id === "typecheck").inScope).toBe(true);
    expect(() => planVerify("M9", PATHS.gate)).toThrow(/unknown milestone/);
  });

  it("package.json runs each path through this file", () => {
    const pkg = JSON.parse(readFileSync(resolve(UI_ROOT, "package.json"), "utf8"));
    for (const p of ["check", "gate", "nightly"]) expect(pkg.scripts[p]).toBe(`node scripts/verify.mjs --path ${p}`);
    expect(pkg.scripts.verify).toBe("node scripts/verify.mjs");
  });
});

describe("which tests run at which size", () => {
  it("both lists are read; folders expand; browser tests are kept off the quick size", () => {
    const root = mirror({
      "test/suite/sizes.json": sizes(["test/suite/A/"], ["test/suite/A/b.browser.test.ts"]),
      "test/sizes.json": sizes(["test/app/x.test.ts"], [], ["test/app/slow/"]),
      "test/suite/A/a.test.ts": "",
      "test/suite/A/b.browser.test.ts": "",
      "test/app/x.test.ts": "",
      "test/app/slow/y.test.tsx": "",
      "test/app/slow/helper.ts": "",
    });
    const r = resolveSizes(root);
    expect(r.problems).toEqual([]);
    expect([...r.quick].sort()).toEqual(["test/app/x.test.ts", "test/suite/A/a.test.ts"]);
    expect(r.background).toEqual(["test/suite/A/b.browser.test.ts"]);
    expect(r.nightly).toEqual(["test/app/slow/y.test.tsx"]);
  });

  it("an unlisted test, an entry matching nothing, a file at two sizes and a quick browser file are problems", () => {
    const root = mirror({
      "test/suite/sizes.json": sizes(["test/suite/a.test.ts", "test/suite/c.browser.test.ts"], [], ["test/suite/a.test.ts"]),
      "test/sizes.json": sizes(["test/gone/"]),
      "test/suite/a.test.ts": "",
      "test/suite/c.browser.test.ts": "",
      "test/forgotten.test.ts": "",
    });
    const r = resolveSizes(root);
    expect(r.problems).toEqual(expect.arrayContaining([
      expect.stringMatching(/test\/suite\/a\.test\.ts is listed at two sizes \(quick and nightly\)/),
      expect.stringMatching(/test\/suite\/c\.browser\.test\.ts is a browser test, which can't run at the quick size/),
      expect.stringMatching(/"test\/gone\/" \(quick\) matches no test file/),
      expect.stringMatching(/test\/forgotten\.test\.ts is not listed at any size.*test\/sizes\.json/),
    ]));
    expect(r.unlisted).toContain("test/forgotten.test.ts");
  });

  it("a file named on its own wins over a folder that holds it", () => {
    const root = mirror({
      "test/suite/sizes.json": sizes(),
      "test/sizes.json": sizes([], ["test/app/one.browser.test.ts"], ["test/app/"]),
      "test/app/one.browser.test.ts": "",
      "test/app/two.test.ts": "",
    });
    const r = resolveSizes(root);
    expect(r.problems).toEqual([]);
    expect(r.background).toEqual(["test/app/one.browser.test.ts"]);
    expect(r.nightly).toEqual(["test/app/two.test.ts"]);
  });

  it("a list that isn't valid JSON, or has an unknown size, is a problem", () => {
    const root = mirror({ "test/suite/sizes.json": "{", "test/sizes.json": JSON.stringify({ quick: [], soon: [] }) });
    const r = resolveSizes(root);
    expect(r.problems.join("\n")).toMatch(/test\/suite\/sizes\.json: not valid JSON/);
    expect(r.problems.join("\n")).toMatch(/unknown size "soon"/);
  });

  it("the suite's own list names only files this mirror has", () => {
    const r = resolveSizes(UI_ROOT);
    expect(r.problems.filter((p: string) => p.startsWith("test/suite/sizes.json"))).toEqual([]);
  });
});

describe("a test step's verdict", () => {
  const step = { files: ["test/a.test.ts", "test/b.test.ts"], uiRoot: "/m" };
  const ran = [{ name: "/m/test/a.test.ts", status: "passed", assertionResults: [] }, { name: "/m/test/b.test.ts", status: "passed", assertionResults: [] }];
  it("passes with its counts", () => {
    expect(classifyTests(0, "", step, { numPassedTests: 7, numFailedTests: 0, numPendingTests: 0, testResults: ran })).toEqual({ status: "PASS", detail: "7 passed in 2 file(s)" });
  });
  it("names the tests that found nothing to check as NOT RUN, never as passed", () => {
    const r = classifyTests(0, "", step, { numPassedTests: 5, numFailedTests: 0, numPendingTests: 2, testResults: ran });
    expect(r.status).toBe("PASS");
    expect(r.detail).toMatch(/^5 passed in 2 file\(s\); 2 NOT RUN/);
  });
  it("fails on a failed test, a file that could not load, a non-zero exit or a missing report", () => {
    expect(classifyTests(1, "", step, { numPassedTests: 5, numFailedTests: 1, testResults: ran }).status).toBe("FAIL");
    const broken = { numPassedTests: 0, numFailedTests: 0, testResults: [{ name: "/m/test/a.test.ts", status: "failed", assertionResults: [] }] };
    expect(classifyTests(1, "", step, broken).detail).toMatch(/1 file\(s\) could not load: test[\\/]a\.test\.ts/);
    expect(classifyTests(1, "", step, { numPassedTests: 9, numFailedTests: 0, testResults: ran }).status).toBe("FAIL");
    expect(classifyTests(0, "", step, null)).toMatchObject({ status: "FAIL", detail: expect.stringMatching(/no test report/) });
  });
  it("a step where every test found nothing to check is PENDING, not PASS: it proved nothing", () => {
    const r = classifyTests(0, "", step, { numPassedTests: 0, numFailedTests: 0, numPendingTests: 40, testResults: ran });
    expect(r).toMatchObject({ status: "PENDING", detail: expect.stringMatching(/^0 passed: all 40 test\(s\).*proved nothing/) });
  });
  it("a listed file no test group ran is FAIL, named", () => {
    const r = classifyTests(0, "", step, { numPassedTests: 3, numFailedTests: 0, testResults: [ran[0]] });
    expect(r).toMatchObject({ status: "FAIL", detail: expect.stringMatching(/1 listed file\(s\) no test group ran .*test\/b\.test\.ts/) });
  });
  it("a listed file two test groups ran is FAIL, named: its counts would double", () => {
    const r = classifyTests(0, "", step, { numPassedTests: 6, numFailedTests: 0, testResults: [...ran, ran[1]] });
    expect(r).toMatchObject({ status: "FAIL", detail: expect.stringMatching(/1 listed file\(s\) ran in more than one test group.*test\/b\.test\.ts/) });
  });
  it("a file that ran at this size though no list puts it here (a listed name is part of its own) is FAIL, named", () => {
    const stray = { name: "/m/test/a.test.tsx", status: "passed", assertionResults: [] };
    const r = classifyTests(0, "", step, { numPassedTests: 9, numFailedTests: 0, testResults: [...ran, stray] });
    expect(r).toMatchObject({ status: "FAIL", detail: expect.stringMatching(/1 file\(s\) ran at this size that no list puts here.*test\/a\.test\.tsx/) });
  });
  it("a size with no tests passes without running anything", () => {
    expect(classifyTests(0, "", { files: [] }, null)).toEqual({ status: "PASS", detail: "no test is listed at this size" });
  });
});

describe("the verdict-line classifiers", () => {
  it("diff --reference: no line is FAIL, DIFFERS is FAIL, theme-changed is PENDING with what moved", () => {
    expect(classifyDiffReference(0, "").status).toBe("FAIL");
    expect(classifyDiffReference(2, "diff --reference: VERDICT same=3 differs=1 theme-changed=4").status).toBe("FAIL");
    const p = classifyDiffReference(2, "diff --reference: VERDICT same=3 differs=0 theme-changed=4\ndiff --reference: VERDICT-THEME moved=2 pixels=99");
    expect(p.status).toBe("PENDING");
    expect(p.detail).toMatch(/2 of them moved pixels \(99 px in total\)/);
    expect(classifyDiffReference(0, "diff --reference: VERDICT same=3 differs=0 theme-changed=0").status).toBe("PASS");
  });
  it("diff --reference over a set that leaves pages out (SPB-165): never PASS, a DIFFERS still FAILs, the count is named", () => {
    const lo = "diff --reference: VERDICT-LEFT-OUT pages=2\ndiff --reference: VERDICT-THEME moved=0 pixels=0\n";
    // diff --reference exits 3 for "every compared page SAME, some left out"; without the left-out line, 3 is a FAIL.
    expect(classifyDiffReference(3, "diff --reference: VERDICT same=3 differs=0 theme-changed=0").status).toBe("FAIL");
    expect(classifyDiffReference(3, `${lo}diff --reference: VERDICT same=3 differs=0 theme-changed=0`).status).toBe("PENDING");
    const same = classifyDiffReference(0, `${lo}diff --reference: VERDICT same=3 differs=0 theme-changed=0`);
    expect(same).toMatchObject({ status: "PENDING", clears: expect.stringMatching(/left-out\.json/) });
    expect(same.detail).toMatch(/3 page\(s\) pixel-identical.*2 page\(s\) the reference set leaves out were not compared/);
    const diff = classifyDiffReference(1, `${lo}diff --reference: VERDICT same=3 differs=1 theme-changed=0`);
    expect(diff.status).toBe("FAIL");
    expect(diff.detail).toMatch(/2 page\(s\) the reference set leaves out/);
    const none = classifyDiffReference(0, `${lo}diff --reference: VERDICT same=0 differs=0 theme-changed=0`);
    expect(none).toMatchObject({ status: "PENDING", detail: expect.stringMatching(/every selected page is left out/) });
    const tc = classifyDiffReference(2, `${lo}diff --reference: VERDICT same=1 differs=0 theme-changed=2`);
    expect(tc.status).toBe("PENDING");
    expect(tc.detail).toMatch(/THEME CHANGED.*2 page\(s\) the reference set leaves out/);
  });
  it("reconcile: ahead pends, stale fails, no line fails", () => {
    expect(classifyReconcile(0, "reconcile: VERDICT in-sync=4 ahead=1 stale=0 unexplained=0 stub=0 error=0").status).toBe("PENDING");
    expect(classifyReconcile(1, "reconcile: VERDICT in-sync=4 ahead=0 stale=1 unexplained=0 stub=0 error=0").status).toBe("FAIL");
    expect(classifyReconcile(0, "").status).toBe("FAIL");
  });
});

describe("running a path", () => {
  const quiet = () => {};
  const fakeSizes = { quick: ["test/a.test.ts"], background: ["test/b.browser.test.ts"], nightly: [], problems: [], unlisted: [] };

  it("each test step gets its size's files; a size with none is not run; a pending step makes the verdict PENDING", () => {
    const seen: Step[] = [];
    const r = runVerify({
      through: "M5", uiRoot: "/m", path: "gate", log: quiet, record: false, exists: () => true, referenceSet: () => true, sizes: fakeSizes,
      run: (step: Step, onOutput: (t: string) => void) => {
        seen.push(step);
        if (step.id === "reconcile") onOutput("reconcile: VERDICT in-sync=2 ahead=1 stale=0 unexplained=0 stub=0 error=0");
        if (step.id === "diff:reference") onOutput("diff --reference: VERDICT same=2 differs=0 theme-changed=0");
        return 0;
      },
      readReport: (st: Step) => ({ numPassedTests: 1, numFailedTests: 0, numPendingTests: 0, testResults: (st.files ?? []).map((f) => ({ name: `/m/${f}`, status: "passed", assertionResults: [] })) }),
    });
    expect(seen.find((s) => s.id === "tests:quick")?.files).toEqual(["test/a.test.ts"]);
    expect(seen.find((s) => s.id === "tests:background")?.files).toEqual(["test/b.browser.test.ts"]);
    expect(seen.map((s) => s.id)).not.toContain("sizes");
    expect(r.verdict).toBe("PENDING");
    expect(r.ok).toBe(true);
  });

  it("a problem in the test lists fails the run before anything else is trusted", () => {
    const r = runVerify({
      through: "M5", uiRoot: "/m", path: "nightly", log: quiet, record: false, exists: () => true, referenceSet: () => true,
      sizes: { ...fakeSizes, problems: ["test/x.test.ts is not listed at any size"] },
      run: () => 0, readReport: () => ({ numPassedTests: 0, numFailedTests: 0, testResults: [] }),
    });
    expect(r.results[0]).toMatchObject({ step: "sizes", status: "FAIL", detail: expect.stringMatching(/not listed at any size/) });
    expect(r.verdict).toBe("FAIL");
  });

  it("check with no page named does not shoot, and says so", () => {
    const seen: string[] = [];
    const r = runVerify({
      through: "M5", uiRoot: "/m", path: "check", log: quiet, record: false, exists: () => true, referenceSet: () => true, sizes: fakeSizes,
      run: (step: Step) => { seen.push(step.id); return 0; },
      readReport: (st: Step) => ({ numPassedTests: 1, numFailedTests: 0, testResults: (st.files ?? []).map((f) => ({ name: `/m/${f}`, status: "passed", assertionResults: [] })) }),
    });
    expect(seen).not.toContain("diff:touched");
    expect(r.results.find((x: { step: string }) => x.step === "diff:touched")).toMatchObject({ status: "PENDING", detail: expect.stringMatching(/NOT ONE PAGE WAS SHOT/) });
  });
});

describe("a mirror with no reference set", () => {
  it("carries on without the comparison: both diff steps are PENDING, never run, never FAIL", () => {
    const seen: string[] = [];
    const r = runVerify({
      through: "M5", uiRoot: "/m", path: "gate", pages: ["Sample.Home"], log: () => {}, record: false, exists: () => true, referenceSet: () => false,
      sizes: { quick: [], background: [], nightly: [], problems: [], unlisted: [] },
      run: (step: Step, onOutput: (t: string) => void) => {
        seen.push(step.id);
        if (step.id === "reconcile") onOutput("reconcile: VERDICT in-sync=2 ahead=0 stale=0 unexplained=0 stub=0 error=0");
        return 0;
      },
    });
    expect(seen).not.toContain("diff:reference");
    expect(r.results.find((x: { step: string }) => x.step === "diff:reference")).toMatchObject({ status: "PENDING", detail: expect.stringMatching(/no reference set/) });
    expect(r.verdict).toBe("PENDING");
  });
});

describe("the result file and --status", () => {
  it("a run writes RUNNING, then its verdict; --status reads it back, and STALE once a mirror file changes", () => {
    const root = mirror({ "src/a.ts": "x", "test/sizes.json": sizes(), "test/suite/sizes.json": sizes() });
    const states: string[] = [];
    runVerify({
      through: "M5", uiRoot: root, path: "nightly", log: () => {}, exists: () => true,
      run: (step: Step) => { states.push(JSON.parse(readFileSync(resultFile(root, "nightly"), "utf8")).status); return step.id === "roundtrip" ? 1 : 0; },
      readReport: () => null,
    });
    expect(states[0]).toBe("RUNNING");
    const s = readStatus(root, "nightly");
    expect(s.line).toMatch(/^VERIFY-STATUS nightly FAIL — finished /);
    expect(s.line).toMatch(/FAIL\s+roundtrip: exit 1/);
    expect(s.code).toBe(1);
    const later = new Date(Date.now() + 5000);
    writeFileSync(join(root, "src", "a.ts"), "xy");
    utimesSync(join(root, "src", "a.ts"), later, later);
    expect(readStatus(root, "nightly").line).toMatch(/^VERIFY-STATUS nightly FAIL STALE/);
  });

  it("--status shows a PASS step's NOT RUN count, so a reader of the status line sees what was not checked", () => {
    const root = mirror({ "src/a.ts": "x" });
    mkdirSync(join(root, "out", "verify"), { recursive: true });
    writeFileSync(resultFile(root, "gate"), JSON.stringify({
      path: "gate", status: "PASS", finishedAt: "2026-11-05T02:00:00Z",
      results: [{ step: "typecheck", status: "PASS", detail: "exit 0" }, { step: "tests:quick", status: "PASS", detail: "9 passed in 3 file(s); 4 NOT RUN (…)" }],
    }));
    const line = readStatus(root, "gate", { fingerprint: () => "" }).line;
    expect(line).toMatch(/PASS\s+tests:quick: 9 passed in 3 file\(s\); 4 NOT RUN/);
    expect(line).not.toMatch(/typecheck/);
  });

  it("no result is NONE; a RUNNING result whose process is gone is FAIL", () => {
    const root = mirror({ "src/a.ts": "x" });
    expect(readStatus(root, "gate")).toMatchObject({ code: 1, line: expect.stringMatching(/^VERIFY-STATUS gate NONE/) });
    mkdirSync(join(root, "out", "verify"), { recursive: true });
    writeFileSync(resultFile(root, "gate"), JSON.stringify({ path: "gate", status: "RUNNING", startedAt: "2026-11-05T01:00:00Z", pid: 4242 }));
    expect(readStatus(root, "gate", { alive: () => true, fingerprint: () => "" }).line).toMatch(/^VERIFY-STATUS gate RUNNING/);
    expect(readStatus(root, "gate", { alive: () => false, fingerprint: () => "" })).toMatchObject({ code: 1, line: expect.stringMatching(/^VERIFY-STATUS gate FAIL — .*stopped before writing a verdict/) });
  });
});
