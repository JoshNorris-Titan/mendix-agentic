/**
 * The Studio Pro MCP seam the port talks through — plain HTTP JSON-RPC (plan Appendix A; no MCP
 * client needed), with the instance guard in front of every session.
 *
 * Three rules this file exists to enforce:
 *   1. **Prove the instance first** (plan §0 rule 3). `list_modules` cannot tell two checkouts of
 *      the same branch apart. `read_file("/theme/web/_instance-id.scss")` is parsed EXACTLY as
 *      Appendix A shows — an explicit line scan, never a regex built in a template literal (**G6**:
 *      `` new RegExp(`instance:\s*…`) `` compiles `\s` away and the guard then fails closed on a
 *      correct server).
 *   2. **Writes are opt-in and named.** `pg_patch_page` is refused unless the client was built with
 *      `allowWrites: true`. Everything else on the tool list is read-only, and any tool not on it is
 *      refused outright — a port must never install a module or write a file.
 *   3. **A timeout is not a failure** (**W7**). The server gives up at 30 s; Studio Pro finishes the
 *      write anyway and, because it serves one request at a time, the next `pg_read_page` blocks
 *      until it is done. So `patchPage` returns `{ timedOut: true }` instead of throwing, and the
 *      caller settles by re-reading.
 *
 * `PortClient` is the interface the port uses, so a test can inject recorded or synthesised
 * responses and step 9 needs no code change. Node only.
 */
import type { JsonValue } from "../ir.ts";
import type { PatchOp } from "../patch/ops.ts";

export interface PatchOutcome {
  /** What the server said, when it said anything. */
  message?: string;
  /** W7: the call timed out. The write may still have landed — settle by re-reading. */
  timedOut: boolean;
  /** How long the call took, in ms. */
  ms: number;
}

/** What the port needs from Studio Pro. Implemented by `McpPortClient`; faked in tests. */
export interface PortClient {
  /** The instance the server serves, proven before anything else. */
  instance(): Promise<string>;
  readPage(page: string): Promise<JsonValue>;
  /** `ped_check_errors` for one document, as TEXT (G9: parse it with ./classify.ts). */
  checkErrors(page: string): Promise<string>;
  patchPage(page: string, patches: readonly PatchOp[]): Promise<PatchOutcome>;
}

const READ_TOOLS = new Set(["pg_read_page", "ped_read_document", "ped_get_schema", "ped_check_errors", "read_file", "list_modules", "ped_find_document", "ped_list_folder"]);
const WRITE_TOOLS = new Set(["pg_patch_page"]);

export class McpError extends Error {}

/** True for the message shape W7 describes. */
export function isTimeout(message: string): boolean {
  return /request timed out|timed out|ETIMEDOUT|AbortError|The operation was aborted/i.test(message);
}

export interface McpOptions {
  /** The instance the server must serve, e.g. "main3". */
  instance: string;
  /** Default: `http://localhost:<port>/mcp`. */
  port?: number;
  url?: string;
  /** Writes are refused unless this is true. */
  allowWrites?: boolean;
  /** Per-call timeout in ms (the server's own is 30 s; give it room and let W7 do its job). */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * The instance marker's `// instance: <id>` line, parsed exactly as Appendix A prescribes.
 * An explicit line scan — see G6.
 */
export function parseInstanceMarker(marker: string): string {
  const line =
    marker
      .split("\n")
      .map((l) => l.trim())
      .find((l) => /^\/\/\s*instance:/i.test(l)) || "";
  return line.replace(/^\/\/\s*instance:\s*/i, "").trim();
}

export class McpPortClient implements PortClient {
  readonly url: string;
  readonly expected: string;
  readonly allowWrites: boolean;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private id = 1;
  private proven: string | undefined;

  constructor(options: McpOptions) {
    this.expected = options.instance;
    this.url = options.url ?? `http://localhost:${options.port ?? 7782}/mcp`;
    this.allowWrites = options.allowWrites === true;
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /** One `tools/call`. Returns the tool's text content. */
  async call(name: string, args: Record<string, unknown>): Promise<string> {
    if (WRITE_TOOLS.has(name)) {
      if (!this.allowWrites) throw new McpError(`${name} is a MODEL WRITE and this client was not built with allowWrites: true — a write is a gated change (plan §0 rule 2)`);
    } else if (!READ_TOOLS.has(name)) {
      throw new McpError(`refusing tool ${name}: the port calls only ${[...READ_TOOLS, ...WRITE_TOOLS].sort().join(", ")}`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const r = await this.fetchImpl(this.url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: this.id++, method: "tools/call", params: { name, arguments: args } }),
        signal: controller.signal,
      });
      const j = (await r.json()) as { error?: unknown; result?: { isError?: boolean; content?: Array<{ text?: string }> } };
      if (j.error) throw new McpError(`${name}: ${JSON.stringify(j.error)}`);
      const text = j.result?.content?.[0]?.text ?? "";
      if (j.result?.isError) throw new McpError(`${name}: ${text}`);
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  async instance(): Promise<string> {
    if (this.proven !== undefined) return this.proven;
    const marker = await this.call("read_file", { path: "/theme/web/_instance-id.scss" });
    const served = parseInstanceMarker(marker);
    if (served !== this.expected) throw new McpError(`the MCP server at ${this.url} serves "${served}", not "${this.expected}" — refusing (plan §0 rule 3)`);
    this.proven = served;
    return served;
  }

  async readPage(page: string): Promise<JsonValue> {
    await this.instance();
    const [moduleName, ...rest] = page.split(".");
    const text = await this.call("pg_read_page", { moduleName, pageName: rest.join("."), depth: 1000 });
    const dots = text.split('"..."').length - 1;
    if (dots) throw new McpError(`${page}: ${dots} "..." node(s) left at depth 1000 — the read is truncated and must not be used as a before-value`);
    return JSON.parse(text) as JsonValue;
  }

  async checkErrors(page: string): Promise<string> {
    await this.instance();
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
