// SPB-128 proof: the suite's screen-demo, target from settings (mirror), on wq-proof's mirror.
import { startDemo } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/plugins/mendix-agentic/skills/screen-demo/scripts/demo-lib.mjs";

const d = await startDemo({ ticket: "spb-128", name: "salesassociate-rfq-worklist-mirror" });
console.log("target:", d.target, "base:", d.base);
console.log(await d.run(async () => {
  await d.go("/SalesQuotation/Homepage", "Signed in as a salesperson, on the home screen", { role: "SalesAssociate" });
  await d.wait(3500);
  await d.caption("Open the worklist of price requests");
  await d.click("cntTileRFQWorklist");
  await d.wait(4000);
  await d.caption("The design copy shows the list with sample data. In the real app this person only sees the requests they may see; the design copy has no access rules on data.");
  await d.wait(5500);
  await d.tab();
  await d.caption("The browser tab, drawn on top (the recording has no browser frame): the app's icon and this screen's name");
  await d.wait(4500);
  console.log("bar visible:", await d.page.locator('[data-mirror-chrome="bar"]').isVisible(), "page visible:", await d.page.locator("body").isVisible());
  await d.caption("");
}));
