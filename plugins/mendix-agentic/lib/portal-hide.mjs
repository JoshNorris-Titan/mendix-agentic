// What the Portal answers, with values that may be a secret hidden (SPB-265).
// Any ...Value (Value, DefaultValue, DeployedValue: a constant's), any key or connection string, a login in an address, and all
// but the host of an address that isn't Mendix's (a webhook's address can be its secret).
const HIDE = /secret|password|passphrase|passwd|token|pwd|key$|auth$|connection[_-]?string|credential|authorization|value$|download[_-]?url/i;
export const bare = (v) => (typeof v === "string" ? v.replace(/(\w:\/\/)[^\s/@]*@/g, "$1(hidden)@")
  .replace(/(https?:\/\/[^\s/?#"']+)([^\s?#"']*)([?#][^\s"']*)?/gi, (_, host, rest, q) => (/\.(mendix|mendixcloud)\.com$/i.test(host) ? host + rest + (q ? "?(hidden)" : "") : rest.length > 1 || q ? `${host}/(hidden)` : host + rest))
  .replace(/\b(Bearer|Basic|MxToken)\s+[\w.~+/=-]{4,}/gi, "$1 (hidden)")
  .replace(/(\b\w*(?:password|passwd|pwd|secret|token|authorization|api[_-]?key)["']?\s*:\s*)("[^"]*"|'[^']*'|(?:Bearer|Basic|MxToken) \(hidden\)|[^\s;&,}]+)/gi, "$1(hidden)")
  .replace(/\b(\w*(?:password|pwd|secret|token|key))\s*=\s*("[^"]*"|'[^']*'|[^\s;&]+)/gi, "$1=(hidden)") : v);
export const hide = (x) => (Array.isArray(x) ? x.map(hide) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, HIDE.test(k) && v !== null && v !== "" ? "(hidden)" : hide(v)])) : bare(x));
