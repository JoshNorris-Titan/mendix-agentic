/**
 * Mendix system texts ("No items found", "Load more...", "Show date picker", …), read from the
 * project's own compiled client entry, `<checkout>/deployment/web/index.js`. Studio Pro writes the
 * app's system texts there as `startApp({ systemTexts: { key: [text per language] } })`, and the
 * real widgets read them at runtime through the client's `translate()`. The compiler also bakes
 * some into page props (e.g. the DatePicker button's `buttonLabel`).
 *
 * The file is imported as text (`?raw`) through the `@checkout` alias, so it follows
 * `mirror.config.json` and its override. Language: the first one listed (Titan Time is English-only).
 */
import indexSource from "@checkout/deployment/web/index.js?raw";

type SystemTexts = Readonly<Record<string, readonly string[]>>;

function parseSystemTexts(source: string): SystemTexts {
  const m = /startApp\((\{[\s\S]*\})\);?[\t\n\r ]*$/.exec(source);
  if (!m?.[1]) throw new Error("deployment/web/index.js: no startApp({...}) call found — has the project been built?");
  const config = JSON.parse(m[1]) as { systemTexts?: SystemTexts };
  if (!config.systemTexts) throw new Error("deployment/web/index.js: startApp config has no systemTexts");
  return config.systemTexts;
}

let cache: SystemTexts | undefined;

/** The system text for `key` (e.g. "mxui.widget.ListView.no_items"), `{n}` filled from `args`. */
export function systemText(key: string, ...args: string[]): string {
  cache ??= parseSystemTexts(indexSource);
  const text = cache[key]?.[0];
  // The real client renders "[No translation]" for a missing key.
  if (text === undefined) return "[No translation]";
  return text.replace(/\{(\d+)\}/g, (match, n: string) => args[Number(n) - 1] ?? match);
}
