// @vitest-environment node
/**
 * S5 — A REAL SESSION THROUGH THE SHOT DAEMON (src/app/shot-daemon.ts), in a TEMPORARY COPY of the
 * checkout (MIRROR_CHECKOUT points at it, MIRROR_SHOTS_DIR at a temp folder, so neither the real
 * checkout, nor ui/out, nor baselines/ is touched).
 *
 * WHY THIS FILE EXISTS. test/suite/S5/shot-daemon.test.ts covers the staleness contract thoroughly — the
 * fingerprint, the refusals, the token, the reaping — but it stops at a FAKE-SESSION boundary:
 * `serve` takes its session and its runner as parameters, so nothing there ever drives a real
 * `openMirror` session through the daemon. The commit that added it named that gap. This closes it.
 *
 * WHAT IT PROVES, and it is not "the daemon replies". The daemon's whole value is that a look costs
 * ~9 s instead of ~34 s; its whole risk is that the look is not the one you would have got inline.
 * So the two load-bearing assertions are:
 *
 *   - a shot taken THROUGH the daemon is byte-identical to the same shot taken INLINE, with the
 *     manifests agreeing on the theme version and all four Mendix versions (case 2). A warm session
 *     rendering even slightly differently from a cold one would make every daemon screenshot a
 *     screenshot you cannot compare with a committed baseline;
 *   - a REFUSAL still refuses through the daemon, with the same exit code and the same
 *     `shot FAILED (unresolved)` message, and writes nothing (case 4). A daemon that swallowed a
 *     refusal would hand back a stale set as if it were fresh.
 *
 * The suite's copy (SPB-164): the page is picked from this app, not named.
 *
 * Case 3 is the long-lived half of the first: two shots through the SAME session must be identical
 * to each other, so leaked page state, a warm optimizer cache or a reused context cannot drift.
 * Case 5 is the lifecycle: `stop()` closes Chromium, removes the daemon file, and the port dies.
 *
 * COST AND MEMORY. Five cases, two sessions, and they are deliberately never alive at once: the
 * inline control is shot first and its session is closed by `runShotOn` before the daemon opens
 * one. This host is memory-bound (15.7 GB, a browser run killed by the OS memory reaper on
 * 2026-09-18 at 0.4 GB free) and this file joins the PARALLEL `browser` project, sharing the
 * machine with two others. Nothing here asserts a wall-clock bound, so it does not belong in
 * SERIAL_BROWSER — the daemon's speed is a claim in its header, not a test.
 *
 * The daemon is wired here EXACTLY as `runShotServe` wires it in src/app/cli.ts (`open: openMirror`,
 * `run: runShotOn`); that function itself cannot be called, because it only returns on SIGINT.
 *
 * ONE FAILURE THAT IS NOT A BUG, and it was hit twice while writing this: a case reporting exit 2 and
 * "a shot daemon is running … but cannot be used: the mirror's own code or config changed since it
 * started" means something WROTE to src/app/**, theme/**, src/config.ts, vite.config.ts or the page
 * registry while this file was running — another agent in the same working tree, an editor saving.
 * That is the fingerprint doing exactly its job to a daemon that really did become the wrong code.
 * Re-run it; do not weaken the assertion.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runShot, runShotOn, type Io } from "../../../src/app/cli.ts";
import { copyCheckout, realConfig, removeCopy } from "../../../src/app/checkout-copy.ts";
import { daemonFile, readDaemonRecord, serve } from "../../../src/app/shot-daemon.ts";
import { openMirror, readManifest, setDir, SHOTS_DIR_ENV, type Manifest, type MirrorSession } from "../../../src/app/shot-core.ts";
import { loadConfig, type MirrorConfig } from "../../../src/config.ts";
import { notHere } from "../support/not-here.ts";
import { copyBuildGap, escapeRe, shootablePage } from "./picks.ts";

/**
 * One page, shot four times: picked from this app (./picks.ts → shootablePage) — a content page whose
 * sample data passes it no parameter, so it renders on its own and an unknown role on it is a refusal.
 */
let PAGE = "";
let GAP: string | undefined;
const noPage = () => GAP ?? "this app has no mirrored content page with a sample-data entry that passes it no parameter";
const saved = { checkout: process.env.MIRROR_CHECKOUT, shots: process.env[SHOTS_DIR_ENV] };
let copy: string;
let shots: string;
let cfg: MirrorConfig;
let daemon: { port: number; stop: () => Promise<void> } | undefined;
/** The daemon's own terminal log — the only proof, from outside, that a request reached it. */
let daemonIo: ReturnType<typeof capture>;
/** The session the daemon holds. Kept so `stop()` can be checked to have really closed it. */
let session: MirrorSession | undefined;

interface Taken {
  manifest: Manifest;
  pngs: Map<string, Buffer>;
}
/** The inline control, and the daemon's first shot; compared against each other and case 3. */
let inline: Taken | undefined;
let viaDaemon: Taken | undefined;

function capture(): Io & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, log: (l) => out.push(l), error: (l) => err.push(l) };
}

const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex").slice(0, 16);

/** The `current` set as it sits on disk right now: its manifest and every PNG it names. */
function take(): Taken {
  const manifest = readManifest(cfg, PAGE, "current");
  expect(manifest, "a manifest was written").toBeTruthy();
  const dir = setDir(cfg, PAGE, "current");
  const pngs = new Map(manifest!.shots.map((s) => [s.png, readFileSync(resolve(dir, s.png))]));
  expect(pngs.size, "the set holds at least one shot").toBeGreaterThan(0);
  return { manifest: manifest!, pngs };
}

/** Byte-for-byte, the same files with the same contents. Hashes, so a failure is readable. */
function samePixels(a: Taken, b: Taken, why: string): void {
  expect([...b.pngs.keys()].sort(), `${why}: the same shot files`).toEqual([...a.pngs.keys()].sort());
  for (const [name, bytes] of a.pngs) {
    const other = b.pngs.get(name)!;
    expect([sha(other), other.byteLength], `${why}: ${name}`).toEqual([sha(bytes), bytes.byteLength]);
  }
}

/** Does anything still answer on the daemon's port? */
function probe(port: number, token: string): Promise<"answered" | "closed"> {
  return new Promise((ok) => {
    const req = httpRequest({ host: "127.0.0.1", port, path: "/health", method: "POST", headers: { "x-shot-token": token, "content-length": 2 } }, () => ok("answered"));
    req.setTimeout(3_000, () => req.destroy(new Error("timeout")));
    req.on("error", () => ok("closed"));
    req.end("{}");
  });
}

beforeAll(() => {
  copy = copyCheckout("shot-daemon");
  shots = mkdtempSync(resolve(tmpdir(), "mirror-s5-daemon-browser-"));
  process.env.MIRROR_CHECKOUT = copy;
  process.env[SHOTS_DIR_ENV] = shots;
  cfg = loadConfig();
  expect(cfg.checkout).toBe(copy);
  // a copy that cannot name its build's Mendix version refuses every shot (an engine gap): NOT RUN, with why
  GAP = copyBuildGap(copy, realConfig().realCheckout);
  PAGE = GAP ? "" : (shootablePage(cfg)?.name ?? "");
}, 120_000);

afterAll(async () => {
  // A daemon is one per shots directory and refuses to start beside another, so it must go even
  // when a case above threw before case 5 stopped it.
  if (daemon) await daemon.stop().catch(() => undefined);
  await session?.close().catch(() => undefined);
  if (saved.checkout === undefined) delete process.env.MIRROR_CHECKOUT;
  else process.env.MIRROR_CHECKOUT = saved.checkout;
  if (saved.shots === undefined) delete process.env[SHOTS_DIR_ENV];
  else process.env[SHOTS_DIR_ENV] = saved.shots;
  removeCopy(copy);
  rmSync(shots, { recursive: true, force: true, maxRetries: 5 });
}, 60_000);

describe("a real session, driven through the shot daemon", () => {
  // FIRST, and alone in its session: the control every later case is compared with. `--no-daemon`
  // is belt and braces (no daemon is running yet) and it is also what a human types to get the
  // cold path back, so the control is literally the documented escape hatch.
  it("1. the inline control: `shot --no-daemon` opens its own session, shoots the copy clean, and is the reference", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    const io = capture();
    expect(await runShot([PAGE, "--no-daemon"], io), io.err.join("\n")).toBe(0);
    expect(io.out.join("\n"), "it really opened a session of its own").toMatch(/dev server http:\/\/127\.0\.0\.1:\d+\//);
    inline = take();
    expect(inline.manifest.theme).toMatchObject({ ok: true, settled: true });
    expect(inline.manifest.mendix?.pinned).toBe(cfg.mendixVersion);
  }, 240_000);

  it("2. the same shot through the daemon is byte-identical, and the manifests agree on the theme and the Mendix versions", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    expect(inline, "case 1 must have left a control").toBeTruthy();
    daemonIo = capture();
    daemon = await serve(daemonIo, {
      open: async (o) => (session = await openMirror({ log: (l) => o.log(`shot: ${l}`) })),
      run: (a, o, s) => runShotOn(a, o, s),
    });
    const record = readDaemonRecord(cfg);
    expect(record?.port, "the daemon advertises the port it is listening on").toBe(daemon.port);

    const io = capture();
    expect(await runShot([PAGE], io), io.err.join("\n")).toBe(0);
    // It went through the daemon, and not inline: the daemon logged the request in its own
    // terminal, and the client never opened a second dev server.
    expect(daemonIo.out.join("\n"), "the daemon logged the request").toMatch(new RegExp(`shot --serve: ${escapeRe(PAGE)} → exit 0`));
    expect(io.out.join("\n"), "no second dev server: the daemon's session answered").not.toMatch(/dev server/);

    viaDaemon = take();
    samePixels(inline!, viaDaemon, "through the daemon vs inline");
    expect(viaDaemon.manifest.theme.version, "the same compiled theme").toBe(inline!.manifest.theme.version);
    expect(viaDaemon.manifest.mendix, "the same four Mendix versions").toEqual(inline!.manifest.mendix);
    // Everything the manifest records about the shots themselves, save the compile's wall clock:
    // two dev servers compiled the same Sass at two different moments.
    const comparable = (m: Manifest) => ({ ...m, takenAt: "", theme: { ...m.theme, compiledAt: "" }, shots: m.shots.map((s) => ({ ...s, theme: { ...s.theme, compiledAt: "" } })) });
    expect(comparable(viaDaemon.manifest), "the manifests agree apart from when they were taken").toEqual(comparable(inline!.manifest));
  }, 300_000);

  it("3. a second shot through the SAME long-lived session does not drift from the first", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    expect(viaDaemon, "case 2 must have shot through the daemon").toBeTruthy();
    const io = capture();
    expect(await runShot([PAGE], io), io.err.join("\n")).toBe(0);
    expect(daemonIo.out.filter((l) => l.includes(`${PAGE} → exit 0`)).length, "two requests served").toBe(2);
    samePixels(viaDaemon!, take(), "the second shot on the same session vs the first");
  }, 180_000);

  // The refusal is the cheapest real one the inline suite drives (test/suite/S5/shot-refusals.browser.test.ts,
  // case a): an unknown --role puts an unresolved marker on the page. Same exit, same message.
  it("4. a refusal still refuses through the daemon: exit 1, the same shot FAILED (unresolved), and nothing written", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    const before = readManifest(cfg, PAGE, "current")?.takenAt;
    expect(before, "there is a set to leave alone").toBeTruthy();
    const io = capture();
    expect(await runShot([PAGE, "--role", "NotARole"], io)).toBe(1);
    expect(io.err.join("\n")).toMatch(/shot FAILED \(unresolved\).*NotARole is not a user role/s);
    expect(daemonIo.out.join("\n"), "the daemon served it and reported the failure").toMatch(new RegExp(`shot --serve: ${escapeRe(PAGE)} --role NotARole → exit 1`));
    expect(readManifest(cfg, PAGE, "current")?.takenAt, "the previous set is untouched").toBe(before);
    samePixels(viaDaemon!, take(), "after a refusal, the set on disk is still the one before it");
  }, 180_000);

  it("5. stop() closes the session's Chromium, removes the daemon file, and the port stops answering", async (ctx) => {
    if (!PAGE) return notHere(ctx, noPage());
    const record = readDaemonRecord(cfg);
    expect(record, "the daemon file is there while it runs").toBeTruthy();
    expect(session?.browser.isConnected(), "the session is open before the stop").toBe(true);

    await daemon!.stop();
    const stopped = daemon!;
    daemon = undefined;

    expect(existsSync(daemonFile(cfg)), "the daemon file goes with the daemon").toBe(false);
    expect(session!.browser.isConnected(), "the session's Chromium closed with it").toBe(false);
    expect(await probe(stopped.port, record!.token), "nothing answers on the port any more").toBe("closed");
  }, 60_000);
});
