// @vitest-environment node
/**
 * S5 — THE SHOT DAEMON'S STALENESS CONTRACT (src/app/shot-daemon.ts).
 *
 * The daemon holds one dev server and one Chromium open across `shot` invocations, which takes a
 * look from ~34 s to ~9 s. The whole risk of doing that is a daemon quietly answering with a
 * screenshot taken by the WRONG session — an old checkout, an old theme pipeline, an old widget
 * registry — because such a screenshot looks exactly like a right one. Every test here is about
 * refusing that, and each is proven able to fail by asserting the opposite case beside it.
 *
 * No Chromium and no dev server: `serve` takes its session and its runner as parameters, so these
 * drive the real HTTP server, the real daemon file and the real fingerprint against a fake session.
 * The end-to-end path (a real session answering a real `shot`) is the browser tier's job.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DAEMON_PROTOCOL,
  daemonFile,
  daemonMismatch,
  fingerprint,
  readDaemonRecord,
  reapStaleRecord,
  serve,
  shootViaDaemon,
  __fingerprintInputs,
  type DaemonRecord,
} from "../../../src/app/shot-daemon.ts";
import { hasSampleData, sampleDataFile, SHOTS_DIR_ENV } from "../../../src/app/shot-core.ts";
import { loadConfig, type MirrorConfig } from "../../../src/config.ts";
import type { Io } from "../../../src/app/cli.ts";
import type { MirrorSession } from "../../../src/app/shot-core.ts";
import { notHere } from "../support/not-here.ts";

const saved = process.env[SHOTS_DIR_ENV];
let shots: string;
let cfg: MirrorConfig;
const stops: Array<() => Promise<void>> = [];

/** Enough of a session for the daemon to hold; nothing here is ever driven. */
const fakeSession = (): MirrorSession => ({ close: async () => undefined }) as unknown as MirrorSession;

function capture(): Io & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, log: (l) => out.push(l), error: (l) => err.push(l) };
}

/** A raw POST, so the token and protocol can be got wrong on purpose. */
function post(port: number, path: string, token: string, body: unknown): Promise<{ status: number; text: string }> {
  return new Promise((ok, fail) => {
    const payload = Buffer.from(JSON.stringify(body), "utf8");
    const req = httpRequest(
      { host: "127.0.0.1", port, path, method: "POST", headers: { "content-type": "application/json", "content-length": payload.length, "x-shot-token": token } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => ok({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    req.on("error", fail);
    req.end(payload);
  });
}

async function start(run: (argv: readonly string[], io: Io, s: MirrorSession) => Promise<number>): Promise<{ port: number; record: DaemonRecord }> {
  const { stop } = await serve(capture(), { open: async () => fakeSession(), run });
  stops.push(stop);
  const record = readDaemonRecord(cfg)!;
  return { port: record.port, record };
}

beforeEach(() => {
  shots = mkdtempSync(resolve(tmpdir(), "mirror-s5-daemon-"));
  process.env[SHOTS_DIR_ENV] = shots;
  cfg = loadConfig();
});

afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
  if (saved === undefined) delete process.env[SHOTS_DIR_ENV];
  else process.env[SHOTS_DIR_ENV] = saved;
  rmSync(shots, { recursive: true, force: true, maxRetries: 5 });
});

describe("the fingerprint covers what goes stale, and only that", () => {
  it("covers the mirror's own Node-side code and config", () => {
    const inputs = __fingerprintInputs(cfg).map((f) => f.split("\\").join("/"));
    const has = (suffix: string): boolean => inputs.some((f) => f.endsWith(suffix));
    expect(has("/src/app/shot-core.ts"), "shot-core").toBe(true);
    expect(has("/src/app/cli.ts"), "cli").toBe(true);
    expect(has("/src/config.ts"), "config").toBe(true);
    expect(has("/vite.config.ts"), "vite config").toBe(true);
    expect(has("/src/pages/registry.ts"), "the page registry").toBe(true);
    // The settings file the engine reads (src/config.ts → configFile), SPB-126: was mirror.config.json.
    expect(has("/.claude/mendix-project.json"), ".claude/mendix-project.json").toBe(true);
    expect(inputs.some((f) => f.includes("/theme/")), "the theme pipeline").toBe(true);
    // The two modules outside src/app that shot-core imports and JUDGES a shot with: change either
    // and a warm daemon is applying rules the client does not have.
    expect(has("/src/data/unresolved.ts"), "the unresolved-marker query").toBe(true);
    expect(has("/src/context.ts"), "the role list").toBe(true);
    // The dependency tree it is running: `npm ci` under a warm daemon must not go unnoticed.
    expect(has("/package-lock.json"), "package-lock.json").toBe(true);
  });

  it("does NOT cover what Vite re-transforms on change — the files a Gate 2 session edits all day", () => {
    const inputs = __fingerprintInputs(cfg).map((f) => f.split("\\").join("/"));
    // A daemon that died whenever a page's TSX or the checkout's SCSS changed would be useless.
    expect(inputs.some((f) => /\/src\/pages\/[A-Z]\w*\.tsx$/.test(f)), "a page's TSX").toBe(false);
    expect(inputs.some((f) => f.includes("/src/components/")), "a widget component").toBe(false);
    expect(inputs.some((f) => f.includes("/themesource/")), "the checkout's SCSS").toBe(false);
    /*
     * THE SAMPLE DATA IS fixtures/data/sample.json — not a file under src/data/, and this
     * assertion used to say "/src/data/" with the label "sample data". That mislabelling is what
     * the real defect hid behind (2026-09-19): every `seed:all` rewrites the fixture, so it must
     * stay OUT of the fingerprint, and the question that actually decides whether a warm daemon
     * can be trusted with it is not "does Vite re-transform it" but "does the daemon's NODE
     * process re-read it" — which is the freshness case below, not this list.
     */
    expect(inputs.some((f) => f.includes("/fixtures/")), "the sample data and the page fixtures").toBe(false);
    expect(inputs.some((f) => f.endsWith("/src/data/dataset.ts")), "the browser's frozen dataset import").toBe(false);
  });

  /*
   * THE OTHER HALF OF THAT CONTRACT, and the one the list above cannot state: a file left out of
   * the fingerprint is only safe if the daemon's own Node process reads it FROM DISK PER REQUEST.
   * `SAMPLE_DATA` (src/data/dataset.ts) is a static import, so in a daemon it is frozen at startup;
   * `hasSampleData` gates `shot`'s unresolved-marker refusal, so a frozen copy of it switched that
   * refusal OFF for a page whose sample data was added after the daemon started — exit 0 with the
   * markers on screen, where `--no-daemon` exits 1.
   *
   * Nothing here writes to fixtures/data/sample.json: `hasSampleData` takes the config, so a
   * temporary uiRoot with a sample.json of its own is enough to ask the question, and the answer
   * can only be right if the read happens at CALL time.
   */
  describe("the sample data is read per request, not held from startup", () => {
    const PROBE = "Mirror.ProbeSampleDataPage";
    let root: string;
    const probeCfg = (): MirrorConfig => ({ ...cfg, uiRoot: root });
    const writeSample = (pages: Record<string, unknown>): void => {
      mkdirSync(resolve(root, "fixtures", "data"), { recursive: true });
      writeFileSync(resolve(root, "fixtures", "data", "sample.json"), JSON.stringify({ defaultRole: "SampleRole", pages }), "utf8");
    };

    beforeEach(() => {
      root = mkdtempSync(resolve(tmpdir(), "mirror-s5-sample-"));
    });
    afterEach(() => {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    });

    it("hasSampleData answers from the file this config names, at the moment it is asked", () => {
      writeSample({});
      expect(hasSampleData(PROBE, probeCfg()), "not in the file yet").toBe(false);
      // The Gate 2 Lane A edit: "if the page has no sample data for the case you are changing, add
      // it — that is part of this gate" (main/CLAUDE.md).
      writeSample({ [PROBE]: { parameters: {} } });
      expect(hasSampleData(PROBE, probeCfg()), "added to the file since").toBe(true);
      // And the real dataset is not what it answered from: the probe's page is not in it.
      expect(hasSampleData(PROBE, cfg), "the real dataset does not hold the probe's page").toBe(false);
    });

    it("…and not from the real dataset: a page this app's fixtures/data/sample.json holds is not in the probe file", (ctx) => {
      const real = JSON.parse(readFileSync(sampleDataFile(cfg), "utf8")) as { pages?: Record<string, unknown> };
      const held = Object.keys(real.pages ?? {})[0];
      if (!held) return notHere(ctx, "this app's fixtures/data/sample.json holds no page yet");
      writeSample({});
      expect(hasSampleData(held, probeCfg()), `this file has no ${held}`).toBe(false);
      expect(hasSampleData(held, cfg), "the real dataset still answers").toBe(true);
    });

    it("a WARM daemon's second request sees sample data added after it started", async () => {
      writeSample({});
      const answers: string[] = [];
      await start(async (argv, io) => {
        // The same call `shoot` makes before it decides whether to refuse a page with markers.
        const answer = hasSampleData(argv[0]!, probeCfg());
        answers.push(`${argv[0]} ${answer}`);
        io.log(`hasSampleData(${argv[0]}) = ${answer}`);
        return 0;
      });

      const first = capture();
      expect(await shootViaDaemon([PROBE], first, cfg)).toBe(0);
      expect(first.out).toContain(`hasSampleData(${PROBE}) = false`);

      // The daemon is NOT restarted, and its fingerprint has not moved: this is the state a Gate 2
      // session leaves it in after adding the page's sample data in another terminal.
      writeSample({ [PROBE]: { parameters: {} } });
      expect(await daemonMismatch(cfg, readDaemonRecord(cfg)!), "the daemon is still usable").toBeUndefined();

      const second = capture();
      expect(await shootViaDaemon([PROBE], second, cfg)).toBe(0);
      expect(second.out, "the gate must see the dataset as it is NOW").toContain(`hasSampleData(${PROBE}) = true`);
      expect(answers).toEqual([`${PROBE} false`, `${PROBE} true`]);
    });
  });

  it("is stable across calls, and MOVES when a covered file's bytes change", () => {
    const before = fingerprint(cfg);
    expect(fingerprint(cfg), "stable").toBe(before);

    const probe = resolve(cfg.uiRoot, "src", "app", "__fingerprint-probe.ts");
    try {
      writeFileSync(probe, "export const probe = 1;\n", "utf8");
      const one = fingerprint(cfg);
      expect(one, "a new file under src/app must move it").not.toBe(before);

      writeFileSync(probe, "export const probe = 2;\n", "utf8");
      const two = fingerprint(cfg);
      expect(two, "different bytes, different hash").not.toBe(one);

      // Content-hashed, not mtime-hashed: a checkout, a branch switch or a seed:all that rewrites a
      // file to the bytes it already had must not look like a change and kill a good daemon.
      writeFileSync(probe, "export const probe = 1;\n", "utf8");
      expect(fingerprint(cfg), "the same bytes hash the same, whatever the mtime").toBe(one);
    } finally {
      rmSync(probe, { force: true });
    }
    expect(fingerprint(cfg), "and removing it puts the hash back").toBe(before);
  });
});

describe("a running daemon", () => {
  it("advertises itself, answers /shot with the runner's exit code and output, and cleans up on stop", async () => {
    const seen: string[][] = [];
    const { port, record } = await start(async (argv, io) => {
      seen.push([...argv]);
      io.log("shot Sample.Reports → current (1 shot)");
      return 0;
    });

    expect(record.protocol).toBe(DAEMON_PROTOCOL);
    expect(record.fingerprint).toBe(fingerprint(cfg));
    expect(record.pid).toBe(process.pid);

    const io = capture();
    expect(await shootViaDaemon(["Sample.Reports"], io, cfg)).toBe(0);
    expect(seen).toEqual([["Sample.Reports"]]);
    expect(io.out).toContain("shot Sample.Reports → current (1 shot)");
    expect(io.err).toEqual([]);

    const file = daemonFile(cfg);
    expect(existsSync(file)).toBe(true);
    await stops.splice(0)[0]!();
    expect(existsSync(file), "the daemon file goes with the daemon").toBe(false);
    expect(await post(port, "/health", record.token, {}).then(() => "answered", () => "closed")).toBe("closed");
  });

  it("passes a non-zero exit code and stderr straight through, so a refusal still refuses", async () => {
    await start(async (_argv, io) => {
      io.error("shot FAILED (asset): HTTP 404 /img/logo.svg");
      return 1;
    });
    const io = capture();
    expect(await shootViaDaemon(["Sample.Reports"], io, cfg)).toBe(1);
    expect(io.err.join("\n")).toMatch(/shot FAILED \(asset\)/);
  });

  it("runs one shot at a time, in the order asked", async () => {
    let live = 0;
    let most = 0;
    const order: string[] = [];
    await start(async (argv) => {
      most = Math.max(most, ++live);
      await new Promise((r) => setTimeout(r, 30));
      order.push(argv[0]!);
      live--;
      return 0;
    });
    const io = capture();
    await Promise.all(["A", "B", "C"].map((p) => shootViaDaemon([p], io, cfg)));
    expect(most, "never two at once").toBe(1);
    expect(order).toEqual(["A", "B", "C"]);
  });

  it("refuses a request without the token", async () => {
    const { port, record } = await start(async () => 0);
    expect((await post(port, "/shot", "not-the-token", { argv: [] })).status).toBe(403);
    expect((await post(port, "/shot", record.token, { argv: [] })).status, "the control: the real token works").toBe(200);
  });
});

describe("a daemon that cannot be trusted is REFUSED, not bypassed", () => {
  /** Rewrites the daemon file, as a daemon from another checkout or another build would have left it. */
  function tamper(patch: Partial<DaemonRecord>): void {
    const r = { ...readDaemonRecord(cfg)!, ...patch };
    writeFileSync(daemonFile(cfg), `${JSON.stringify(r, null, 2)}\n`, "utf8");
  }

  it("different protocol, different checkout, different shots dir, different code — each named, and none of them shoots", async () => {
    let ran = 0;
    await start(async () => {
      ran++;
      return 0;
    });

    const cases: Array<[Partial<DaemonRecord>, RegExp]> = [
      [{ protocol: DAEMON_PROTOCOL + 1 }, /speaks protocol/],
      [{ checkout: "C:\\somewhere\\else" }, /holds the checkout/],
      [{ shotRoot: "C:\\somewhere\\else" }, /writes to/],
      [{ fingerprint: "0".repeat(32) }, /code, its dependencies or its config changed/],
    ];
    const good = readDaemonRecord(cfg)!;
    for (const [patch, expected] of cases) {
      tamper(patch);
      const io = capture();
      expect(await shootViaDaemon(["Sample.Reports"], io, cfg), `${JSON.stringify(patch)} must not shoot`).toBe(2);
      expect(io.err.join("\n")).toMatch(expected);
      expect(io.err.join("\n"), "and it must say how to recover").toMatch(/--serve|--no-daemon/);
      writeFileSync(daemonFile(cfg), `${JSON.stringify(good, null, 2)}\n`, "utf8");
    }
    expect(ran, "not one of them reached the session").toBe(0);

    // The control: unchanged, the same call goes through.
    const io = capture();
    expect(await shootViaDaemon(["Sample.Reports"], io, cfg)).toBe(0);
    expect(ran).toBe(1);
  });

  it("a daemon file pointing at a port nobody is listening on is refused, not hung", async () => {
    const record: DaemonRecord = {
      protocol: DAEMON_PROTOCOL,
      port: 1,
      pid: process.pid,
      token: "x",
      fingerprint: fingerprint(cfg),
      startedAt: new Date().toISOString(),
      checkout: cfg.checkout,
      shotRoot: shots,
    };
    mkdirSync(shots, { recursive: true });
    writeFileSync(daemonFile(cfg), `${JSON.stringify(record, null, 2)}\n`, "utf8");
    expect(await daemonMismatch(cfg, record)).toMatch(/not answering/);
    const io = capture();
    expect(await shootViaDaemon(["Sample.Reports"], io, cfg)).toBe(2);
  });
});

describe("a daemon file left behind by a dead process", () => {
  it("is reaped, so the next shot runs inline instead of wedging", () => {
    const record: DaemonRecord = {
      protocol: DAEMON_PROTOCOL,
      port: 59_999,
      // A pid that cannot be running: process 0 is not addressable, and the loop below proves it.
      pid: 0x7ffffffe,
      token: "x",
      fingerprint: fingerprint(cfg),
      startedAt: new Date().toISOString(),
      checkout: cfg.checkout,
      shotRoot: shots,
    };
    mkdirSync(shots, { recursive: true });
    writeFileSync(daemonFile(cfg), `${JSON.stringify(record, null, 2)}\n`, "utf8");
    expect(existsSync(daemonFile(cfg))).toBe(true);
    reapStaleRecord(cfg);
    expect(existsSync(daemonFile(cfg)), "a record whose process is gone is removed").toBe(false);
  });

  it("but a record whose process IS alive is left alone", () => {
    const record: DaemonRecord = {
      protocol: DAEMON_PROTOCOL,
      port: 59_999,
      pid: process.pid,
      token: "x",
      fingerprint: fingerprint(cfg),
      startedAt: new Date().toISOString(),
      checkout: cfg.checkout,
      shotRoot: shots,
    };
    mkdirSync(shots, { recursive: true });
    writeFileSync(daemonFile(cfg), `${JSON.stringify(record, null, 2)}\n`, "utf8");
    reapStaleRecord(cfg);
    expect(existsSync(daemonFile(cfg))).toBe(true);
  });

  it("a corrupt daemon file reads as no daemon rather than throwing", () => {
    mkdirSync(shots, { recursive: true });
    writeFileSync(daemonFile(cfg), "{ this is not json", "utf8");
    expect(readDaemonRecord(cfg)).toBeUndefined();
    expect(readFileSync(daemonFile(cfg), "utf8")).toContain("not json");
  });
});

describe("two daemons for one shots directory", () => {
  it("the second refuses to start", async () => {
    await start(async () => 0);
    await expect(serve(capture(), { open: async () => fakeSession(), run: async () => 0 })).rejects.toThrow(/already running/);
  });
});
