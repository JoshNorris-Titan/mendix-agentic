/**
 * Self-tests for the golden harness: what counts as equal, what must not, and that the four
 * negative controls bite in every DOM shape (including the fallbacks for a case with no U+00A0).
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Text as MxText } from "mendix/widgets/web/Text";
import { afterAll, describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { checkOracleVersion, compareDom, NBSP, normalize, oracleVersion, runControls, runGolden, serialize } from "../../golden/harness.ts";
import * as S from "../../golden/stubs.ts";

function dom(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

describe("harness: comparison rules", () => {
  it("classes compare as a set (order and duplicates do not matter)", () => {
    expect(compareDom(dom(`<div class="a b c"></div>`), dom(`<div class="c  a b a"></div>`)).equal).toBe(true);
    expect(compareDom(dom(`<div class="a b"></div>`), dom(`<div class="a"></div>`)).equal).toBe(false);
  });

  it("class attribute presence is compared (class=\"\" is not the same as no class)", () => {
    expect(compareDom(dom(`<div class=""></div>`), dom(`<div></div>`)).equal).toBe(false);
  });

  it("attributes compare as a set of name/value pairs", () => {
    expect(compareDom(dom(`<div role="button" tabindex="0"></div>`), dom(`<div tabindex="0" role="button"></div>`)).equal).toBe(true);
    expect(compareDom(dom(`<div tabindex="0"></div>`), dom(`<div tabindex="-1"></div>`)).equal).toBe(false);
    expect(compareDom(dom(`<div tabindex="0"></div>`), dom(`<div></div>`)).equal).toBe(false);
  });

  it("U+00A0 is not a space, and is never trimmed", () => {
    expect(compareDom(dom(`<span>${NBSP}</span>`), dom(`<span> </span>`)).equal).toBe(false);
    expect(compareDom(dom(`<span>${NBSP}</span>`), dom(`<span></span>`)).equal).toBe(false);
    expect(compareDom(dom(`<span>a${NBSP}</span>`), dom(`<span>a</span>`)).equal).toBe(false);
    expect(compareDom(dom(`<span> a</span>`), dom(`<span>a</span>`)).equal).toBe(false);
    expect(compareDom(dom(`<span>${NBSP}</span>`), dom(`<span>${NBSP}</span>`)).equal).toBe(true);
  });

  it("class tokens split on ASCII whitespace only — U+00A0 is part of a token", () => {
    expect(compareDom(dom(`<div class="a${NBSP}b"></div>`), dom(`<div class="a b"></div>`)).equal).toBe(false);
  });

  it("structure, tag and namespace are compared", () => {
    expect(compareDom(dom(`<div><span></span></div>`), dom(`<div><div><span></span></div></div>`)).equal).toBe(false);
    expect(compareDom(dom(`<h1></h1>`), dom(`<h2></h2>`)).equal).toBe(false);
    expect(compareDom(dom(`<div></div>`), dom(`<div></div><div></div>`)).equal).toBe(false);
  });

  it("N1: adjacent text nodes merge; N2: zero-length text nodes drop", () => {
    const a = dom(`<button> Save</button>`);
    const b = dom(`<button></button>`);
    const btn = b.querySelector("button")!;
    btn.append(document.createTextNode(""), document.createTextNode(" "), document.createTextNode("Save"));
    expect(compareDom(a, b).equal).toBe(true);
    const empty = dom(`<span></span>`);
    empty.querySelector("span")!.append(document.createTextNode(""));
    expect(compareDom(dom(`<span></span>`), empty).equal).toBe(true);
  });

  it("N3: React useId values are canonicalized but reference structure is kept", () => {
    const oracle = dom(`<label for="«r5»" id="«r5»-label"></label><input id="«r5»">`);
    const mirror = dom(`<label for="_r_9_" id="_r_9_-label"></label><input id="_r_9_">`);
    expect(compareDom(oracle, mirror).equal).toBe(true);
    const crossed = dom(`<label for="_r_9_" id="_r_9_-label"></label><input id="_r_a_">`);
    expect(compareDom(oracle, crossed).equal).toBe(false);
    expect(compareDom(dom(`<input id="tb1">`), dom(`<input id="tb2">`)).equal).toBe(false);
  });

  it("N4: widget instance counters in ids are canonicalized", () => {
    expect(compareDom(dom(`<div id="dg:Datagrid@2-column0"></div>`), dom(`<div id="dg:Datagrid@7-column0"></div>`)).equal).toBe(true);
    expect(compareDom(dom(`<div id="dg:Datagrid@2-column0"></div>`), dom(`<div id="dg:Datagrid@7-column1"></div>`)).equal).toBe(false);
    // not an id-reference attribute: compared exactly
    expect(compareDom(dom(`<div title="Datagrid@2"></div>`), dom(`<div title="Datagrid@7"></div>`)).equal).toBe(false);
  });

  it("serialize() shows U+00A0 visibly", () => {
    expect(serialize(dom(`<span class="b a">${NBSP}</span>`))).toBe(`<span class="a b">\n  #text "\\u00a0"`);
    expect(normalize(dom(`<i></i>`))).toHaveLength(1);
  });
});

describe("harness: negative controls", () => {
  const shapes: Record<string, string> = {
    "with U+00A0": `<span class="mx-text mx-name-x">${NBSP}</span>`,
    "text with a space, no U+00A0": `<h2 class="mx-text mx-name-x">Active Sessions</h2>`,
    "text without spaces": `<span class="mx-name-x">Reports</span>`,
    "no text at all": `<div class="mx-name-x"><div class="inner"></div></div>`,
    "no class at all": `<p>hello world</p>`,
    "fragment of two roots": `<input class="form-control" id="tb1"><div class="alert">x</div>`,
  };
  for (const [label, html] of Object.entries(shapes)) {
    it(`all four controls fail for: ${label}`, () => {
      const oracle = dom(html);
      const mirror = dom(html);
      expect(compareDom(oracle, mirror).equal).toBe(true);
      const results = runControls(oracle, mirror);
      expect(results.map((r) => r.id)).toEqual(["a-class", "b-nbsp", "c-wrapper", "d-tag"]);
      for (const r of results) expect(r.failed, `${r.id}: ${r.mutation}`).toBe(true);
      // the controls work on clones: the mirror DOM is untouched
      expect(mirror.innerHTML).toBe(oracle.innerHTML);
    });
  }

  it("control (b) uses the U+00A0 removal when the DOM has one, and says which variant it used otherwise", () => {
    const withNbsp = runControls(dom(shapes["with U+00A0"]!), dom(shapes["with U+00A0"]!));
    expect(withNbsp.find((r) => r.id === "b-nbsp")!.mutation).toBe("removed one U+00A0");
    const withSpace = runControls(dom(shapes["text with a space, no U+00A0"]!), dom(shapes["text with a space, no U+00A0"]!));
    expect(withSpace.find((r) => r.id === "b-nbsp")!.mutation).toMatch(/turned one ASCII space into U\+00A0/);
    const noText = runControls(dom(shapes["no text at all"]!), dom(shapes["no text at all"]!));
    expect(noText.find((r) => r.id === "b-nbsp")!.mutation).toMatch(/inserted a U\+00A0 text node/);
  });

  it("runGolden on a real widget reports the empty-caption case's controls as failing", async () => {
    const r = await runGolden(
      <MxText class="mx-name-e" renderMode="span" caption={S.text("")} />,
      <MxText class="mx-name-e" renderMode="span" caption={S.text("")} />,
    );
    expect(r.comparison.equal).toBe(true);
    expect(r.controls.every((c) => c.failed)).toBe(true);
    expect(r.controls.find((c) => c.id === "b-nbsp")!.mutation).toBe("removed one U+00A0");
  });
});

describe("harness: Mendix version check", () => {
  const tmp = mkdtempSync(join(tmpdir(), "mirror-s0-version-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it("the project, its build, the oracle install and the pin all agree (11.12.0 at the last F5, 2026-10-09)", () => {
    // The 11.12.2 install also exists on this machine, but the last F5 build in deployment/ was made by 11.12.0, and the oracle
    // must be the install that BUILT the widgets being rendered. mirror.config.json points at that install. If an F5 ever
    // runs under another version, the project/build versions move and the pin + install move with them (one config edit).
    expect(oracleVersion.pinned).toBe(loadConfig().mendixVersion);
    const versions = [oracleVersion.project.version, oracleVersion.install.version, oracleVersion.build.version];
    expect(new Set([oracleVersion.pinned, ...versions]).size, versions.join(" / ")).toBe(1);
    expect(oracleVersion.project.source).toMatch(/deployment[\\/]model[\\/]metadata\.json$/);
  });

  it("fails loudly when the project was built with another version (override root → temp checkout)", () => {
    mkdirSync(join(tmp, "deployment", "model"), { recursive: true });
    mkdirSync(join(tmp, "deployment", "web"), { recursive: true });
    writeFileSync(join(tmp, "deployment", "model", "metadata.json"), JSON.stringify({ RuntimeVersion: "11.13.0" }));
    writeFileSync(
      join(tmp, "deployment", "web", "rollup.config.mjs"),
      `import x from "file://C:/Program Files/Mendix/11.13.0/modeler/tools/node/x.mjs";`,
    );
    const cfg = loadConfig({ env: { MIRROR_CHECKOUT: tmp } });
    expect(cfg.checkout).toBe(tmp);
    expect(() => checkOracleVersion(cfg)).toThrow(/MENDIX VERSION MISMATCH/);
  });
});
