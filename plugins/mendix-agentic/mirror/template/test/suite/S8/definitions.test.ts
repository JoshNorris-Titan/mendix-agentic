/**
 * S8 — src/components/composites/definitions.ts is exactly what the checkout's widget packages
 * declare today (widget XML inside widgets/*.mpk, read by translator/widget-xml.ts). A widget upgrade in
 * the checkout fails this test until the file is regenerated:
 *
 *   S8_WRITE_DEFINITIONS=1 npx vitest run test/suite/S8/definitions.test.ts
 *
 * The two generated files are compared as CODE: their comment lines (the header, which names the
 * file that generated it and an example association that differed per app) are not compared; every
 * other line is, and the definitions are also compared as data.
 *
 * Also checks each definition's version against the package the checkout installs (the version each
 * `.mjs` in deployment/web/widgets was built from is not in the file, so the check is that the `.mpk`
 * and the definition are the same release). A composite the app does not install (the Marketplace
 * Keyboard Shortcut) keeps the definition carried over from the engine's (translator/widget-xml.ts).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { WIDGET_DEFINITIONS } from "../../../src/components/composites/definitions.ts";
import { loadWidgetVersions } from "../../../translator/port/mpk.ts";
import { notHere } from "../support/not-here.ts";
import { COMPOSITE_PACKAGES, definitionsModule, modelPropsModule, parseXml, readCompositeDefinitions } from "../../../translator/widget-xml.ts";

const cfg = loadConfig();
const WIDGETS = resolve(cfg.checkout, "widgets");
const FILE = resolve(cfg.uiRoot, "src", "components", "composites", "definitions.ts");
const PROPS_FILE = resolve(cfg.uiRoot, "src", "components", "composites", "model-props.ts");

/** A generated module without its comment lines (and line endings normalized). */
function code(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => !/^\s*(\/\*\*|\*\/|\*(\s|$)|\/\/)/.test(l))
    .join("\n");
}

describe("composite widget definitions", () => {
  const fresh = readCompositeDefinitions(WIDGETS, WIDGET_DEFINITIONS);

  it("definitions.ts equals the checkout's widget packages", () => {
    const text = definitionsModule(fresh);
    if (process.env.S8_WRITE_DEFINITIONS === "1") writeFileSync(FILE, text);
    expect(code(readFileSync(FILE, "utf8"))).toBe(code(text));
    expect(WIDGET_DEFINITIONS).toEqual(fresh);
  });

  it("model-props.ts equals the interfaces generated from the same definitions", () => {
    const text = modelPropsModule(fresh);
    if (process.env.S8_WRITE_DEFINITIONS === "1") writeFileSync(PROPS_FILE, text);
    expect(code(readFileSync(PROPS_FILE, "utf8"))).toBe(code(text));
  });

  it("covers every composite, each at the version the checkout installs", (ctx) => {
    expect(Object.keys(WIDGET_DEFINITIONS).sort()).toEqual(Object.keys(COMPOSITE_PACKAGES).sort());
    const installed = loadWidgetVersions(cfg.checkout);
    const want: Record<string, string> = {};
    const got: Record<string, string> = {};
    for (const [id, pkg] of Object.entries(COMPOSITE_PACKAGES)) {
      if (!existsSync(resolve(WIDGETS, pkg))) continue; // carried over: nothing in this checkout to compare with
      want[id] = installed[id] ?? `(${pkg} has no readable version)`;
      got[id] = WIDGET_DEFINITIONS[id]!.version;
    }
    if (!Object.keys(want).length) notHere(ctx, `the checkout installs none of the composites' packages (${WIDGETS})`);
    expect(got).toEqual(want);
  });

  it("the XML reader fails loudly on what it does not read", () => {
    expect(() => parseXml("<a><b></a>")).toThrow(/closes/);
    expect(() => parseXml("<a>&nbsp;</a>")).toThrow(/unknown XML entity/);
    expect(parseXml('<a x="1&amp;2">t&lt;u</a>')).toEqual({ name: "a", attrs: { x: "1&2" }, children: [], text: "t<u" });
  });
});
