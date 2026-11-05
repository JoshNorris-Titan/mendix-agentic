/**
 * The Studio-Pro-closed proof's teeth (M5 P3 step 2 acceptance).
 *
 * Preloaded with `node --import` in front of a fixture pull, this replaces every way a Node process
 * can reach the network with a throw. If the disk reader ever opened a socket — to Studio Pro's MCP
 * server or anywhere else — the pull would fail loudly here instead of quietly working because
 * Studio Pro happened to be running.
 *
 * Why this instead of closing Studio Pro: Studio Pro is Josh's, and another agent needs it. This is
 * a stronger check anyway — closing Studio Pro only proves the MCP server was unreachable at that
 * moment, while this proves the process makes no outbound connection at all.
 *
 * test/suite/P3/pull-offline.test.ts runs a pull under it (must succeed) AND an MCP pull under it (must
 * fail), so the guard is proved to bite.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const refuse = (what) => {
  throw new Error(`offline-guard: ${what} — this process must not touch the network (M5 P3: a fixture pull works with Studio Pro closed)`);
};

globalThis.fetch = () => refuse("fetch()");
globalThis.WebSocket = function () {
  refuse("new WebSocket()");
};

for (const [name, keys] of [
  ["node:net", ["connect", "createConnection"]],
  ["node:tls", ["connect"]],
  ["node:http", ["request", "get"]],
  ["node:https", ["request", "get"]],
  ["node:dgram", ["createSocket"]],
  ["node:dns", ["lookup", "resolve", "resolve4", "resolve6"]],
]) {
  const mod = require(name);
  for (const key of keys) {
    if (typeof mod[key] === "function") mod[key] = () => refuse(`${name}.${key}()`);
  }
}

const net = require("node:net");
net.Socket.prototype.connect = function () {
  refuse("net.Socket#connect()");
};
