// What the Portal answers, with values that may be a secret hidden (SPB-265).
// Any ...Value (Value, DefaultValue, DeployedValue: a constant's), any key or connection string, a login in an address, and all
// but the host of an address that isn't Mendix's (a webhook's address can be its secret).
const HIDE = /secret|password|passphrase|passwd|token|pwd|key$|auth$|connection[_-]?string|credential|authorization|value$|download[_-]?url/i;
// name=value, name: value, "name":"value", "password is x", "X-Api-Key x"
const VALUE = String.raw`(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:Bearer|Basic|MxToken) \(hidden\)|(?:[^\s;&]|[;&](?=\S))+)`;   // too much hidden is better than half a password
const NAMED = new RegExp(String.raw`((?:\b[\w-]*(?:password|passwd|pwd|secret|token|authorization|key)["']?(?:\s*[:=]\s*|\s+is\s+)|api[_-]key\s+))${VALUE}`, "gi");
export const bare = (v) => (typeof v === "string" ? v.replace(/(\w:\/\/)[^\s/@]*@/g, "$1(hidden)@")
  .replace(/(https?:\/\/[^\s/?#"']+)([^\s?#"']*)([?#][^\s"']*)?/gi, (_, host, rest, q) => (/\.(mendix|mendixcloud)\.com$/i.test(host) ? host + rest + (q ? "?(hidden)" : "") : rest.length > 1 || q ? `${host}/(hidden)` : host + rest))
  .replace(/\b(Bearer|Basic|MxToken)\s+[\w.~+/=-]{4,}/gi, "$1 (hidden)")
  .replace(NAMED, "$1(hidden)") : v);
export const hide = (x) => (Array.isArray(x) ? x.map(hide) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, HIDE.test(k) && v !== null && v !== "" ? "(hidden)" : hide(v)])) : bare(x));
// Whether a setting's value may be a secret: by its name, by how it looks, or because someone said so (`more`). The one test for
// changing settings (lib/portal-environment.mjs) and for reading them (release-runbook's cloud-read.mjs).
export const SECRET_NAME = /secret|pass|pwd|token|key|credential|auth|connection|cert|private|salt|sign|login|\bpin\b/i;
export const RANDOM = /(?=[^\s.]*\d)(?=[^\s.]*[A-Za-z])[\w+/=~-]{20,}|[\w+/=~-]{40,}/;
export const mayBeSecret = (name, value, more = false) => { const s = value === null || value === undefined ? "" : String(value); return s !== "" && (!!more || SECRET_NAME.test(name) || RANDOM.test(s) || bare(s) !== s); };
