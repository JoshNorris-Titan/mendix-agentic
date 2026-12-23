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
// A value that is plainly what its type says is no secret, whatever its name ("Core.TokenMinutes" = 5). `type` is a constant's DataType, or
// "custom" for a custom runtime setting, which has none: there a number stays hidden when the name says password, secret or PIN.
function plain(name, s, type) {
  const t = String(type ?? ""), bool = /^(true|false)$/i.test(s), number = /^-?\d{1,19}(\.\d{1,19})?$/.test(s);
  if (t === "custom") return bool || (number && !/pass(word|wd|phrase)|pwd|secret|\bpin\b/i.test(name));
  return /bool/i.test(t) ? bool : /int|long|decimal|float/i.test(t) ? number : /date/i.test(t) ? /^\d[\dTZ:. /+-]{5,39}$/.test(s) : false;
}
export const mayBeSecret = (name, value, more = false, type = null) => {
  const s = value === null || value === undefined ? "" : String(value);
  return s !== "" && (!!more || (!plain(name, s, type) && (SECRET_NAME.test(name) || RANDOM.test(s) || PATH.test(s) || bare(s) !== s)));
};
/** What a cell of the environment register means: `blank`, "" and an empty cell are one and the same. */
export const cellMeans = (cell) => { const s = String(cell ?? "").trim().replace(/^`|`$/g, ""); return /^(blank|""|'')$/i.test(s) ? "" : s; };
