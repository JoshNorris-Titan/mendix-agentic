// The design-options workflow (Design levels 3 and 4) checks designs against the right screen rules:
// the starter's only for a project marked conventions: "starter", otherwise the project's own rule files from the
// project facts. Its agent count and designs per agent follow the level.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const workflow = read(PLUGIN, "workflows", "design-options.js");
const skill = read(PLUGIN, "skills", "design-options", "SKILL.md");

// Runs the workflow with stub agents; returns every prompt, by phase.
async function run(args) {
  const src = workflow.replace(/^export const meta/m, "const meta");
  const prompts = { Directions: [], Design: [], Check: [] };
  const agent = async (p, opts) => {
    prompts[opts.phase].push(p);
    if (opts.phase === "Directions") return { directions: [1, 2, 3, 4, 5, 6, 7].map((i) => ({ name: `d${i}`, idea: `idea ${i}` })) };
    if (opts.phase === "Design") {
      const n = Number((p.match(/Draw exactly ([0-9]+) design/) || [])[1]);
      return { designs: Array.from({ length: n }, () => ({ title: "t", summary: "s", markup: "<div data-ux-changed></div>", css: "", script: "", frame: {}, good: [], watchOut: [], buildNotes: [] })) };
    }
    return { verdict: "ok", issues: [] };
  };
  const pipeline = (items, first, then) => Promise.all(items.map(async (x) => then(await first(x), x)));
  const out = await new Function("args", "phase", "agent", "pipeline", "log", `return (async () => {${src}})()`)(args, () => {}, agent, pipeline, () => {});
  return { prompts, out };
}

// What `node lib/settings.mjs review` prints for a workspace with these settings.
function facts(settings) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-design-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
    const r = spawnSync(process.execPath, [path.join(PLUGIN, "lib", "settings.mjs"), "--workspace", ws, "review"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
}

const base = { element: "Orders filter bar", brief: "filters" };
const all = (p) => [...p.Directions, ...p.Design, ...p.Check];

test("a starter-style project's designs are checked against the starter's screen rules", async () => {
  const { prompts, out } = await run({ ...base, projectFacts: facts({ conventions: "starter" }) });
  assert.equal(out.designs.length, 6);
  for (const p of all(prompts)) {
    assert.match(p, /the starter's house style/);
    assert.match(p, /No Atlas: no Atlas classes/);
    assert.match(p, /WCAG 2\.2 AA/);
  }
  for (const p of prompts.Check) assert.match(p, /Report only real breaks: Atlas use, inline styles/);
});

test("any other project designs to its own rule files, and the starter's rules are not checked", async () => {
  const f = facts({ workflow: { rules: ["main/CLAUDE.md"] } });
  assert.match(f, /^House style: the project's own/m);
  const { prompts } = await run({ ...base, projectFacts: f });
  for (const p of all(prompts)) {
    assert.doesNotMatch(p, /No Atlas: no Atlas classes/);
    assert.doesNotMatch(p, /hand-built CSS-grid tables/);
    assert.match(p, /follows its own screen and styling rules, not the starter's/);
    assert.match(p, /Project facts:\n[\s\S]*Project rule files[^\n]*main.CLAUDE\.md/);
    // what the connection can build, and accessibility, hold on every project
    assert.match(p, /No snippets, no new layouts, no nanoflows/);
    assert.match(p, /WCAG 2\.2 AA/);
  }
  for (const p of prompts.Check) {
    assert.match(p, /Report only real breaks: anything the project's own rule files forbid/);
    assert.match(p, /Do not report a starter-only rule/);
    assert.doesNotMatch(p, /Report only real breaks: Atlas use/);
  }
});

test("no project facts given: each agent is told to get them, and the starter's rules are conditional", async () => {
  const { prompts } = await run(base);
  for (const p of all(prompts)) {
    assert.match(p, /Project facts: not given\. Run node "\$\{CLAUDE_PLUGIN_ROOT\}\/lib\/settings\.mjs" review/);
    assert.match(p, /If its House style line says starter, these starter rules apply/);
  }
  for (const p of prompts.Check) assert.match(p, /starter-only rules count only when the House style line says starter/);
  // standard Mendix mode is decided the same way: from the review output the agent fetches
  for (const p of all(prompts)) assert.match(p, /If its output has a "Widgets: standard Mendix mode" line, this replaces every rule above about which widgets to use[\s\S]*A table is a Data grid 2/);
  for (const p of prompts.Check) assert.match(p, /If the project facts have a "Widgets: standard Mendix mode" line, a Data grid 2, layout grid, table widget or another stock or Marketplace widget is never a break/);
});

test("the skill hands the workflow the project facts", () => {
  assert.match(skill, /lib\/settings\.mjs" review/);
  assert.match(skill, /"projectFacts":/);
  assert.match(workflow, /a\.projectFacts/);
});

test("standard Mendix mode: designs use Data grid 2 and stock widgets, which are never a break", async () => {
  for (const settings of [{ conventions: "starter", standardMendixMode: true }, { workflow: { rules: ["main/CLAUDE.md"] }, standardMendixMode: true }]) {
    const f = facts(settings);
    assert.match(f, /^Widgets: standard Mendix mode/m);
    const { prompts } = await run({ ...base, projectFacts: f });
    for (const p of all(prompts)) {
      assert.match(p, /Standard Mendix mode is on for this project: design with Mendix's own widgets\. A table is a Data grid 2/);
      assert.doesNotMatch(p, /Tables are hand-built CSS-grid tables/);
      assert.doesNotMatch(p, /No layout grid, group box or table widget/);
    }
    for (const p of prompts.Check) assert.doesNotMatch(p, /Report only real breaks: [^\n]*a layout grid or table widget/);
  }
});

test("standard Mendix mode off: the starter's designs keep hand-built tables, word for word as before", async () => {
  const f = facts({ conventions: "starter", standardMendixMode: false });
  assert.doesNotMatch(f, /^Widgets:/m);
  const { prompts } = await run({ ...base, projectFacts: f });
  for (const p of all(prompts)) {
    assert.match(p, /No layout grid, group box or table widget\. Tables are hand-built CSS-grid tables with server-side paging/);
    assert.match(p, /Filters, sort, paging, mode and error text live on a non-persistent holder object/);
    assert.doesNotMatch(p, /Standard Mendix mode/);
  }
  for (const p of prompts.Check) assert.match(p, /Report only real breaks: Atlas use, inline styles, raw colours, a layout grid or table widget/);
});

// Design levels: level 3 = 2-4 agents and 6-8 designs, level 4 = 5-7 agents and 10-15 designs.
test("level 3 by default: three design agents, two designs each, six designs A-F", async () => {
  const { prompts, out } = await run(base);
  assert.equal(out.level, 3);
  assert.equal(prompts.Directions.length, 1);
  assert.equal(prompts.Design.length, 3);
  assert.equal(prompts.Check.length, 3);
  assert.deepEqual(out.designs.map((d) => d.id), ["A", "B", "C", "D", "E", "F"]);
  assert.deepEqual(out.designs.map((d) => d.agent), [1, 1, 2, 2, 3, 3]);
  for (const p of prompts.Design) assert.match(p, /Draw exactly 2 designs within your direction/);
});

test("level 4 by default: six design agents, twelve designs", async () => {
  const { prompts, out } = await run({ ...base, level: 4 });
  assert.equal(prompts.Design.length, 6);
  assert.equal(out.designs.length, 12);
  assert.equal(out.designs.at(-1).id, "L");
});

test("agent count and designs per agent are parameters, held to the level's ranges", async () => {
  assert.equal((await run({ ...base, level: 3, agents: 4, designsPerAgent: 2 })).out.designs.length, 8);
  assert.equal((await run({ ...base, level: 3, agents: 2, designsPerAgent: 3 })).out.designs.length, 6);
  assert.equal((await run({ ...base, level: 4, agents: 5, designsPerAgent: 3 })).out.designs.length, 15);
  assert.equal((await run({ ...base, level: 4, agents: 7, designsPerAgent: 2 })).out.designs.length, 14);
  await assert.rejects(run({ ...base, level: 3, agents: 5 }), /level 3 uses 2-4 design agents/);
  await assert.rejects(run({ ...base, level: 3, agents: 4, designsPerAgent: 3 }), /level 3 makes 6-8 designs/);
  await assert.rejects(run({ ...base, level: 4, agents: 4 }), /level 4 uses 5-7 design agents/);
  await assert.rejects(run({ ...base, level: 4, agents: 7, designsPerAgent: 3 }), /level 4 makes 10-15 designs/);
  await assert.rejects(run({ ...base, level: 4, agents: 5, designsPerAgent: 1 }), /level 4 makes 10-15 designs/);
  await assert.rejects(run({ ...base, level: 2 }), /levels 1 and 2 are drawn by the main session/);
  await assert.rejects(run({ ...base, designsPerAgent: 4 }), /designsPerAgent must be 1-3/);
});

test("given directions set the agent count and skip the directions agent", async () => {
  const { prompts, out } = await run({ ...base, directions: ["Inline", "Drawer", "Tabs"] });
  assert.equal(prompts.Directions.length, 0);
  assert.equal(out.agents, 3);
  assert.deepEqual(out.directions.map((d) => d.name), ["Inline", "Drawer", "Tabs"]);
  await assert.rejects(run({ ...base, level: 4, directions: ["a", "b", "c"] }), /level 4 uses 5-7 design agents/);
});

test("designs are drawn in Mendix's own markup for the Designer's page, against the app's compiled theme", async () => {
  const { prompts } = await run({ ...base, themeCss: "work/ui-ux-designer/theme.css" });
  for (const p of prompts.Design) {
    assert.match(p, /ui-ux-designer\/reference\/widget-markup\.md/);
    assert.match(p, /data-ux-changed/);
    assert.match(p, /Show ONLY the part that changes, in place, with a slim edge/);
    assert.match(p, /work\/ui-ux-designer\/theme\.css/);
    assert.match(p, /data-ux-popup/);
    assert.doesNotMatch(p, /tokens/i);
  }
  for (const p of prompts.Check) assert.match(p, /markup Mendix would not render for the widget it claims to be/);
});

test("a design agent that returns nothing is reported as dropped", async () => {
  const src = workflow.replace(/^export const meta/m, "const meta");
  let n = 0;
  const agent = async (p, opts) => {
    if (opts.phase === "Directions") return { directions: [1, 2, 3].map((i) => ({ name: `d${i}`, idea: "x" })) };
    if (opts.phase === "Design") return n++ === 1 ? null : { designs: [{ title: "t" }, { title: "u" }] };
    return { verdict: "ok", issues: [] };
  };
  const pipeline = (items, first, then) => Promise.all(items.map(async (x) => then(await first(x), x)));
  const out = await new Function("args", "phase", "agent", "pipeline", "log", `return (async () => {${src}})()`)(base, () => {}, agent, pipeline, () => {});
  assert.deepEqual(out.dropped, ["CD d2"]);
  assert.deepEqual(out.designs.map((d) => d.id), ["A", "B", "E", "F"]);
});

test("a rerun redraws just the missing directions, with ids past every slot the first run used", async () => {
  // first run: 3 agents x 2; the middle agent (C, D) came back empty, so A, B, E, F are in hand
  const first = await (async () => {
    const src = workflow.replace(/^export const meta/m, "const meta");
    let n = 0;
    const agent = async (p, opts) => {
      if (opts.phase === "Directions") return { directions: [1, 2, 3].map((i) => ({ name: `d${i}`, idea: "x" })) };
      if (opts.phase === "Design") return n++ === 1 ? null : { designs: [{ title: "t" }, { title: "u" }] };
      return { verdict: "ok", issues: [] };
    };
    const pipeline = (items, f1, then) => Promise.all(items.map(async (x) => then(await f1(x), x)));
    return new Function("args", "phase", "agent", "pipeline", "log", `return (async () => {${src}})()`)(base, () => {}, agent, pipeline, () => {});
  })();
  const inHand = first.designs.map((d) => d.id);
  assert.deepEqual(inHand, ["A", "B", "E", "F"]);
  // the rerun's firstId is the first run's agents x designsPerAgent, as the skill says
  const { prompts, out } = await run({ ...base, level: 3, rerun: true, directions: ["d2"], firstId: first.agents * first.designsPerAgent });
  assert.equal(prompts.Directions.length, 0);
  assert.equal(out.rerun, true);
  assert.equal(out.agents, 1);
  assert.deepEqual(out.designs.map((d) => d.id), ["G", "H"]);
  assert.equal(new Set([...inHand, ...out.designs.map((d) => d.id)]).size, 6, "no id is reused");
  assert.equal((await run({ ...base, level: 4, rerun: true, directions: ["a", "b"], designsPerAgent: 3 })).out.designs.length, 6);
  await assert.rejects(run({ ...base, rerun: true }), /a rerun names the directions to redraw/);
  await assert.rejects(run({ ...base, level: 3, rerun: true, directions: ["a", "b", "c", "d", "e"] }), /level 3 uses 1-4 design agents on a rerun/);
  await assert.rejects(run({ ...base, level: 3, rerun: true, directions: ["a", "b", "c"], designsPerAgent: 3 }), /level 3 makes 6-8 designs/);
  await assert.rejects(run({ ...base, level: 3, rerun: true, directions: ["a", "b"], firstId: 6 }), /a level 3 rerun can't go past design 8: firstId 6 \+ 4 = 10/);
  assert.equal((await run({ ...base, level: 3, rerun: true, directions: ["a", "b"], designsPerAgent: 1, firstId: 6 })).out.designs.length, 2);
  // the skill's rerun advice is what the workflow accepts
  assert.match(skill, /`"rerun": true`, `directions` set to just the missing ones/);
  assert.match(skill, /`firstId` set to the first run's `agents` × `designsPerAgent`/);
  assert.match(skill, /the rerun takes `firstId: 6`, giving G and H/);
  assert.doesNotMatch(skill, /number of designs already in hand/);
});

test("the workflow refuses rerun and firstId values it can't use", async () => {
  for (const bad of ["yes", 1, null]) await assert.rejects(run({ ...base, rerun: bad, directions: ["a"] }), /rerun must be true or false/);
  for (const bad of [-1, 1.5, "4", null]) await assert.rejects(run({ ...base, firstId: bad }), /firstId must be a whole number from 0/);
  assert.equal((await run({ ...base, firstId: 0 })).out.designs[0].id, "A");
  assert.equal((await run({ ...base, rerun: false })).out.rerun, false);
});

test("the workflow's ids win over any id a design agent sets", async () => {
  const src = workflow.replace(/^export const meta/m, "const meta");
  const agent = async (p, opts) => {
    if (opts.phase === "Directions") return { directions: [1, 2, 3].map((i) => ({ name: `d${i}`, idea: "x" })) };
    if (opts.phase === "Design") return { designs: [{ id: "A", title: "t" }, { id: "A", title: "u" }] };
    return { verdict: "ok", issues: [] };
  };
  const pipeline = (items, first, then) => Promise.all(items.map(async (x) => then(await first(x), x)));
  const out = await new Function("args", "phase", "agent", "pipeline", "log", `return (async () => {${src}})()`)(base, () => {}, agent, pipeline, () => {});
  assert.deepEqual(out.designs.map((d) => d.id), ["A", "B", "C", "D", "E", "F"]);
});

test("the class-order rule is the same in the markup reference, the Designer skill and the design agents' brief", async () => {
  const ref = read(PLUGIN, "skills", "ui-ux-designer", "reference", "widget-markup.md");
  const designer = read(PLUGIN, "skills", "ui-ux-designer", "SKILL.md");
  const { prompts } = await run(base);
  for (const [name, text] of [["widget-markup.md", ref], ["ui-ux-designer SKILL.md", designer], ["design prompt", prompts.Design[0]]]) {
    assert.match(text, /mx-name-\{(?:Widget)?Name\} \{Class\} \{design-property classes\}/, name);
    assert.doesNotMatch(text, /mx-name-\{(?:Widget)?Name\}`? first/, name);
  }
});

test("design options belongs to the Designer: its texts name that page, with no mirror and no old gate numbers", () => {
  for (const text of [skill, read(PLUGIN, "skills", "design-options", "reference", "workflow-args.md"), workflow]) {
    assert.doesNotMatch(text, /mirror/i);
    assert.doesNotMatch(text, /Gate \d|gate-\d/);
    assert.doesNotMatch(text, /on the Project Manager(?:'s)? page|work\/project-manager/);
  }
});
