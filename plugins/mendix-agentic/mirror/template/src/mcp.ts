/**
 * The one Studio Pro connection client the mirror uses (Node only) — added for the starter.
 *
 * Earlier mirrors had three copies of this (fixtures/pull-model.mjs, scripts/oracle.mjs and
 * translator/port/mcp.ts), each proving the instance with a marker file written into the checkout
 * (`/theme/web/_instance-id.scss`). Here there is one client and one proof:
 *
 *   1. **Read-only unless told otherwise.** Only the tools in READ_TOOLS are allowed. The single
 *      write tool the mirror knows, `pg_patch_page` (the port's apply step), is refused unless the
 *      client is built with `allowWrites: true`. Anything else is refused outright.
 *   2. **Prove the app before the first read** (`proveApp`): the modules Studio Pro serves
 *      (`list_modules`, minus `System`) must be exactly the modules in the configured checkout's
 *      model on disk. A Studio Pro left open on another app answers on the same kind of port; a
 *      different module set is a refusal. (Two checkouts of the same app cannot be told apart this
 *      way; the starter has one checkout per workspace.)
 *   3. **A timeout is not a failure** for a write: the caller settles by re-reading (port).
 *
 * Plain MCP over HTTP: `initialize` once (keeping the `mcp-session-id` when the server sends one),
 * then `tools/call`. Answers may come back as JSON or as server-sent events; both are read.
 * Studio Pro 11.15.0 answered plain JSON without a handshake (tested 2026-10-22); the handshake is
 * sent anyway, as the MCP spec requires.
 */
import { listAllModules } from "./model/read.ts";
import type { MirrorConfig } from "./config.ts";

export const READ_TOOLS: ReadonlySet<string> = new Set([
  "pg_read_page",
  "ped_read_document",
  "ped_get_schema",
  "ped_check_errors",
  "ped_find_document",
  "ped_list_folder",
  "read_file",
  "glob",
  "list_modules",
]);
export const WRITE_TOOLS: ReadonlySet<string> = new Set(["pg_patch_page"]);

export class McpError extends Error {}

export interface McpClientOptions {
  port: number;
  /** Default `http://localhost:<port>/mcp`. */
  url?: string;
  /** `pg_patch_page` is refused unless this is true. */
  allowWrites?: boolean;
  /** Per-call timeout (ms). Studio Pro's own is 30 s; give it room. Default 180 s. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** True for the message shape a timed-out call produces. */
export function isTimeout(message: string): boolean {
  return /request timed out|timed out|ETIMEDOUT|AbortError|The operation was aborted/i.test(message);
}

function parseBody(text: string): unknown {
  const body = text.includes("data:")
    ? text
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5))
        .join("")
    : text;
  return body.trim() ? JSON.parse(body) : null;
}

export class McpClient {
  readonly url: string;
  readonly allowWrites: boolean;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private id = 1;
  private session: string | undefined;
  private initialized = false;

  constructor(options: McpClientOptions) {
    this.url = options.url ?? `http://localhost:${options.port}/mcp`;
    this.allowWrites = options.allowWrites === true;
    this.timeoutMs = options.timeoutMs ?? 180_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async post(body: unknown): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
      if (this.session) headers["mcp-session-id"] = this.session;
      const r = await this.fetchImpl(this.url, { method: "POST", headers, body: JSON.stringify(body), signal: controller.signal });
      const sid = r.headers.get("mcp-session-id");
      if (sid) this.session = sid;
      return parseBody(await r.text());
    } finally {
      clearTimeout(timer);
    }
  }

  private async init(): Promise<void> {
    if (this.initialized) return;
    await this.post({ jsonrpc: "2.0", id: this.id++, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mendix-mirror", version: "1" } } });
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized" });
    this.initialized = true;
  }

  /** One `tools/call`; returns the tool's text content. */
  async call(name: string, args: Record<string, unknown>): Promise<string> {
    if (WRITE_TOOLS.has(name)) {
      if (!this.allowWrites) throw new McpError(`${name} is a MODEL WRITE and this client was not built with allowWrites: true — a write is a gated change`);
    } else if (!READ_TOOLS.has(name)) {
      throw new McpError(`refusing tool ${name}: the mirror calls only ${[...READ_TOOLS, ...WRITE_TOOLS].sort().join(", ")}`);
    }
    await this.init();
    const j = (await this.post({ jsonrpc: "2.0", id: this.id++, method: "tools/call", params: { name, arguments: args } })) as {
      error?: unknown;
      result?: { isError?: boolean; content?: Array<{ text?: string }> };
    } | null;
    if (!j) throw new McpError(`${name}: empty answer from ${this.url}`);
    if (j.error) throw new McpError(`${name}: ${JSON.stringify(j.error)}`);
    const text = (j.result?.content ?? []).map((c) => c.text ?? "").join("\n");
    if (j.result?.isError) throw new McpError(`${name}: ${text}`);
    return text;
  }

  /** A tool whose answer is JSON. */
  async json(name: string, args: Record<string, unknown>): Promise<unknown> {
    return JSON.parse(await this.call(name, args));
  }

  private toolArgs: Map<string, Set<string>> | undefined;

  /**
   * The argument names a tool takes on this Studio Pro (`tools/list`). They differ between
   * versions: 11.12's `ped_read_document` has no `depth`, and rejects a call that sends one
   * (tested on SPB Starter, 11.12.6, 2026-10-29). Throws rather than guess when the list can't be
   * read or doesn't name the tool, so a version difference is never decided by a failed call.
   */
  async argNames(name: string): Promise<Set<string>> {
    if (!this.toolArgs) {
      await this.init();
      const found = new Map<string, Set<string>>();
      let cursor: string | undefined;
      do {
        const j = (await this.post({ jsonrpc: "2.0", id: this.id++, method: "tools/list", params: cursor ? { cursor } : {} })) as {
          error?: unknown;
          result?: { nextCursor?: string; tools?: Array<{ name: string; inputSchema?: { properties?: Record<string, unknown> } }> };
        } | null;
        if (!j) throw new McpError(`tools/list: empty answer from ${this.url}`);
        if (j.error || !j.result?.tools) throw new McpError(`tools/list: ${JSON.stringify(j.error ?? j)}`);
        for (const t of j.result.tools) found.set(t.name, new Set(Object.keys(t.inputSchema?.properties ?? {})));
        cursor = j.result.nextCursor;
      } while (cursor);
      this.toolArgs = found;
    }
    const args = this.toolArgs.get(name);
    if (!args) throw new McpError(`tools/list from ${this.url} has no tool ${name}`);
    return args;
  }
}

/** A client for the configured app's Studio Pro (`mendix-project.json` → mcpPort; `MCP_URL` overrides the endpoint). */
export function clientFor(cfg: MirrorConfig, options: Partial<McpClientOptions> = {}): McpClient {
  return new McpClient({ port: cfg.mcpPort, ...(process.env.MCP_URL ? { url: process.env.MCP_URL } : {}), ...options });
}

/**
 * Proves the Studio Pro on the port serves the configured checkout's app: the module set it serves
 * (`list_modules` minus `System`) equals the module set of the model on disk. Returns the module
 * list; throws `McpError` naming the difference otherwise.
 */
export async function proveApp(client: McpClient, cfg: MirrorConfig): Promise<string[]> {
  const served = ((await client.json("list_modules", {})) as { modules?: Array<{ moduleName: string }> }).modules ?? [];
  const live = served.map((m) => m.moduleName).filter((m) => m !== "System").sort();
  const disk = listAllModules(cfg.checkout);
  const onlyLive = live.filter((m) => !disk.includes(m));
  const onlyDisk = disk.filter((m) => !live.includes(m));
  if (onlyLive.length || onlyDisk.length) {
    throw new McpError(
      `the Studio Pro at ${client.url} does not serve ${cfg.checkout}: ` +
        `${onlyLive.length ? `it has ${onlyLive.join(", ")} that the checkout does not` : ""}` +
        `${onlyLive.length && onlyDisk.length ? "; " : ""}` +
        `${onlyDisk.length ? `the checkout has ${onlyDisk.join(", ")} that it does not` : ""}. ` +
        `Open this workspace's app in Studio Pro (port ${cfg.mcpPort}), or save it if a module was just added.`,
    );
  }
  return live;
}

/**
 * `pg_read_page` output → the disk reader's shape (src/model/light.ts), for the comparisons the
 * oracle and the port make. Studio Pro 11.15.0 changed one thing the disk reader does not follow
 * (tested on the POC, 2026-10-22): a pluggable widget's Image-typed property comes back as
 * `{ "$Type": "CustomWidgets$StaticImage", "image": "<Module.Images.Name>" }` instead of the bare
 * name, and an EMPTY one comes back as `{ "$Type": "CustomWidgets$StaticImage" }` instead of being
 * left out. The model on disk still stores the bare name. Folding the live shape back keeps the
 * fixtures, the translator and the roundtrip unchanged; the port refuses to write an Image-typed
 * property on 11.15 for the same reason (translator/port/preflight.ts).
 */
export function normalizeMcpPage<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (x && typeof x === "object" && !Array.isArray(x) && (x as Record<string, unknown>).$Type === "CustomWidgets$StaticImage") {
        const image = (x as Record<string, unknown>).image;
        if (typeof image === "string" && image !== "") out[k] = image;
        continue; // empty: the disk reader leaves it out
      }
      out[k] = walk(x);
    }
    return out;
  };
  return walk(value) as T;
}
