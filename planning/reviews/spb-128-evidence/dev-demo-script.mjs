// SPB-128 proof: the suite's screen-demo, target "dev" from settings, on Titan Time's cloud dev. Look only.
import { startDemo } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/skills/screen-demo/scripts/demo-lib.mjs";
import { CHANGE_WORDS, nameWords } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/skills/screen-demo/scripts/lib/env.mjs";

const d = await startDemo({ ticket: "spb-128", name: "consultant-browser-tab-dev" });
console.log("target:", d.target, "base:", d.base);

// Look-only check: try the first control on screen that reads like a change; the recorder must refuse it.
async function tryGuard(where) {
  const named = await d.page.locator("[class*=mx-name-]").evaluateAll((els) => els
    .filter((e) => e.matches("button, a, .btn, [role=button]") && e.offsetParent)
    .map((e) => ({ name: [...e.classList].find((c) => c.startsWith("mx-name-"))?.slice(8), text: (e.innerText || e.title || "").trim() })));
  const change = named.find((n) => n.name && CHANGE_WORDS.test(`${n.text} ${nameWords(n.name)}`));
  if (!change) return console.log(`guard (${where}): no change control on screen`);
  try {
    await d.click(change.name);
    console.log(`GUARD FAILED (${where}): the click went through: ${change.name}`);
  } catch (e) {
    console.log(`guard (${where}):`, String(e.message).split("\n")[0]);
  }
}

console.log(await d.run(async () => {
  await d.page.goto(d.base + "/");
  await d.settle(2000);
  await d.tab();
  await d.caption("The browser tab, drawn on top (the recording has no browser frame): the app's icon and the page's name");
  await d.wait(5000);
  await tryGuard("sign-in page");
  await d.signIn("manual_consultant", "Signed in as a consultant, on cloud dev");
  await d.wait(5000);
  await tryGuard("dashboard");
  await d.caption("On cloud dev the recorder only looks: buttons that change data are refused for anyone not listed as a test account that may change things");
  await d.wait(5500);
  await d.caption("");
}));
