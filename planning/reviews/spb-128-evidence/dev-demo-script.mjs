// SPB-128 proof: the suite's screen-demo, target "dev" from settings, on Titan Time's cloud dev. Look only.
import { startDemo } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/skills/screen-demo/scripts/demo-lib.mjs";
import { CHANGE_WORDS } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/skills/screen-demo/scripts/lib/env.mjs";

const d = await startDemo({ ticket: "spb-128", name: "consultant-browser-tab-dev" });
console.log("target:", d.target, "base:", d.base);
console.log(await d.run(async () => {
  await d.page.goto(d.base + "/");
  await d.settle(2000);
  await d.tab();
  await d.caption("The browser tab, drawn on top (the recording has no browser frame): the app's icon and the page's name");
  await d.wait(5000);
  await d.signIn("manual_consultant", "Signed in as a consultant, on cloud dev");
  await d.wait(5000);

  // Look-only check: find a control on screen that reads like a change, and show the recorder refuses it.
  const named = await d.page.locator("[class*=mx-name-]").evaluateAll((els) => els
    .filter((e) => e.matches("button, a, .btn, [role=button]") && e.offsetParent)
    .map((e) => ({ name: [...e.classList].find((c) => c.startsWith("mx-name-"))?.slice(8), text: (e.innerText || e.title || "").trim() })));
  console.log("controls:", named.map((n) => `${n.name}=${n.text}`).join(" | "));
  const change = named.find((n) => n.name && CHANGE_WORDS.test(n.text));
  if (change) {
    try {
      await d.click(change.name);
      console.log("GUARD FAILED: the click went through:", change.name);
    } catch (e) {
      console.log("guard:", String(e.message).split("\n")[0]);
    }
  } else console.log("guard: no change control on this screen to try");
  await d.caption("On cloud dev the recorder only looks: buttons that change data are refused for anyone not listed as a test account that may change things");
  await d.wait(5500);
  await d.caption("");
}));
