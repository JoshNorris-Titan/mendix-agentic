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
// An address with more than a host in it, Mendix's own included: what follows the host can be the secret.
const PATH = /\w:\/\/[^\s/?#"']+(?:\/[^\s"']|[?#][^\s"'])/;
// Whether a name says its number is a secret: one of these as a whole word (DoorPin, Smtp.Pass; not Shipping), unless the name goes on to
// say a duration, count, size or limit (TokenLifetimeMinutes). The long words also count inside another one (doorpassword).
const SAYS = /^(pass|pwd|pin|key|token|credentials?)$|password|passwd|passphrase|secret/i;
const MEASURE = /^(lifetime|duration|expiry|expiration|timeout|ttl|age|interval|period|delay|validity|ms|millis|milliseconds?|secs?|seconds?|mins?|minutes?|hours?|days?|weeks?|months?|years?|count|attempts|retries|tries|size|length|len|bits|bytes|kb|mb|limit|max|maximum|minimum|threshold|quota)$/i;
function saysSecret(name) {
  const words = String(name).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").split(/[^A-Za-z]+/);
  const at = words.findLastIndex((w) => SAYS.test(w));
  return at >= 0 && !words.slice(at + 1).some((w) => MEASURE.test(w));
}
// A value that is plainly what its type says is no secret. `type` is a constant's DataType, or "custom" for a custom runtime setting, which has none.
function plain(name, s, type) {
  const t = String(type ?? ""), bool = /^(true|false)$/i.test(s), number = /^-?\d{1,19}(\.\d{1,19})?$/.test(s);
  return bool || (/^custom$|int|long|decimal|float/i.test(t) ? number && !saysSecret(name) : /date/i.test(t) ? /^\d[\dTZ:. /+-]{5,39}$/.test(s) : false);
}
export const mayBeSecret = (name, value, more = false, type = null) => {
  const s = value === null || value === undefined ? "" : String(value);
  return s !== "" && (!!more || (!plain(name, s, type) && (SECRET_NAME.test(name) || saysSecret(name) || RANDOM.test(s) || PATH.test(s) || bare(s) !== s)));
};
/** Whether two values of the register are the same: upper and lower case count, except in the words it uses itself. */
export const sameCell = (a, b) => a === b || (/^(true|false|on|off|blank|default|set)$/i.test(a) && a.toLowerCase() === b.toLowerCase());
/** What a cell of the environment register means: `blank`, "" and an empty cell are one and the same. */
export const cellMeans = (cell) => { const s = String(cell ?? "").trim().replace(/^`|`$/g, ""); return /^(blank|""|'')$/i.test(s) ? "" : s; };
