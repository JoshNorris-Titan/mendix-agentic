/**
 * The Studio Pro seam the port talks through. Starter version: a thin wrapper over the one shared
 * client (src/mcp.ts), which owns the read-only allowlist, the opt-in write and the app proof.
 *
 * Three rules this file exists to enforce:
 *   1. **Prove the app first.** `instance()` runs src/mcp.ts → `proveApp` (the module set Studio
 *      Pro serves equals the checkout's on disk) and checks the app name the caller named
 *      (`--instance <name>`, which must be `.claude/mendix-project.json` → name).
 *   2. **Writes are opt-in and named.** `pg_patch_page` is refused unless the client was built with
 *      `allowWrites: true`.
 *   3. **A timeout is not a failure.** Studio Pro finishes a timed-out write anyway, so
 *      `patchPage` returns `{ timedOut: true }` instead of throwing, and the caller settles by
 *      re-reading.
 *
 * Studio Pro version differences handled here, behind `loadConfig().mendixVersion`:
 * `ped_check_errors` takes `filters: { documentType, documentNamePrefix }` on 11.15 and
 * `documents: [{ documentType, documentName }]` before it (measured on 11.12.0 and 11.12.2), and a
 * page read is normalised to the disk reader's shape (src/mcp.ts → normalizeMcpPage).
 *
 * `PortClient` is the interface the port uses, so a test can inject recorded responses. Node only.
 */
import type { JsonValue } from "../ir.ts";
import type { PatchOp } from "../patch/ops.ts";
import { loadConfig } from "../../src/config.ts";
import { versionAtLeast } from "../../src/model/mendix-version.ts";
import { McpClient, McpError, isTimeout, normalizeMcpPage, proveApp } from "../../src/mcp.ts";

export { McpError, isTimeout } from "../../src/mcp.ts";

export interface PatchOutcome {
  /** What the server said, when it said anything. */
  message?: string;
  /** The call timed out. The write may still have landed — settle by re-reading. */
  timedOut: boolean;
  /** How long the call took, in ms. */
  ms: number;
}

/** What the port needs from Studio Pro. Implemented by `McpPortClient`; faked in tests. */
export interface PortClient {
  /** The app the server serves, proven before anything else. */
  instance(): Promise<string>;
  readPage(page: string): Promise<JsonValue>;
  /** `ped_check_errors` for one document, as TEXT (parse it with ./classify.ts). */
  checkErrors(page: string): Promise<string>;
  patchPage(page: string, patches: readonly PatchOp[]): Promise<PatchOutcome>;
}

export interface McpOptions {
  /** The app name the caller expects (`.claude/mendix-project.json` → name). */
  instance: string;
  /** Default: `http://localhost:<port>/mcp`. */
  port?: number;
  url?: string;
  /** Writes are refused unless this is true. */
  allowWrites?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class McpPortClient implements PortClient {
  readonly url: string;
  readonly expected: string;
  readonly allowWrites: boolean;
  private readonly client: McpClient;
  private proven: string | undefined;
  private readonly mendixVersion: string;

  constructor(options: McpOptions) {
    const cfg = loadConfig();
    this.expected = options.instance;
    this.allowWrites = options.allowWrites === true;
    this.mendixVersion = cfg.mendixVersion;
    this.client = new McpClient({
      port: options.port ?? cfg.mcpPort,
      ...(options.url ? { url: options.url } : {}),
      allowWrites: this.allowWrites,
      ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    });
    this.url = this.client.url;
  }

  async call(name: string, args: Record<string, unknown>): Promise<string> {
    return this.client.call(name, args);
  }

  async instance(): Promise<string> {
    if (this.proven !== undefined) return this.proven;
    const cfg = loadConfig();
    if (this.expected !== cfg.instance) throw new McpError(`--instance "${this.expected}" is not this workspace's app ("${cfg.instance}", .claude/mendix-project.json → name) — refusing`);
    await proveApp(this.client, cfg);
    this.proven = cfg.instance;
    return this.proven;
  }

  async readPage(page: string): Promise<JsonValue> {
    await this.instance();
    const [moduleName, ...rest] = page.split(".");
    const text = await this.call("pg_read_page", { moduleName, pageName: rest.join("."), depth: 1000 });
    const dots = text.split('"..."').length - 1;
    if (dots) throw new McpError(`${page}: ${dots} "..." node(s) left at depth 1000 — the read is truncated and must not be used as a before-value`);
    return normalizeMcpPage(JSON.parse(text) as JsonValue);
  }

  async checkErrors(page: string): Promise<string> {
    await this.instance();
    // 11.15: `filters`; before 11.15: `documents` (measured on 11.12.x only).
    if (versionAtLeast(this.mendixVersion, "11.15.0")) {
      return this.call("ped_check_errors", { filters: { documentType: "Pages$Page", documentNamePrefix: page } });
    }
    return this.call("ped_check_errors", { documents: [{ documentType: "Pages$Page", documentName: page }] });
  }

  async patchPage(page: string, patches: readonly PatchOp[]): Promise<PatchOutcome> {
    await this.instance();
    const [moduleName, ...rest] = page.split(".");
    const t0 = Date.now();
    try {
      const message = await this.call("pg_patch_page", { moduleName, pageName: rest.join("."), patches });
      return { message, timedOut: false, ms: Date.now() - t0 };
    } catch (e) {
      const message = (e as Error).message;
      if (isTimeout(message)) return { message, timedOut: true, ms: Date.now() - t0 };
      throw e;
    }
  }
}
