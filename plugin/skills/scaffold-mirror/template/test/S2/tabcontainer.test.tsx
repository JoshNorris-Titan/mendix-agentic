/**
 * S2 matrix — TabContainer ×{2 tabs, hidden tab}.
 *
 * AGAINST A HAND FIXTURE, NOT THE REAL WIDGET. The real TabContainer.js pulls in the Mendix
 * client store and throws outside the client (asserted below, so this stays true only while it
 * is true). The fixtures in ./fixtures/TabContainer.*.html were written by hand from
 * widget-dom-contract.md §3 and a reading of TabContainer.js; they prove the mirror matches that
 * reading, not what Mendix renders. The four negative controls still run against the mirror.
 */
import { TabContainer as MxTabContainer } from "mendix/widgets/web/TabContainer";
import { describe, expect, it } from "vitest";
import { TabContainer, TabPage, Text } from "../../src/components/index.ts";
import { golden, render } from "../golden/harness.ts";
import * as S from "../golden/stubs.ts";
import { mirror } from "./env.tsx";
import { handFixture } from "./handFixture.tsx";
import twoTabs from "./fixtures/TabContainer.two-tabs.html?raw";
import hiddenTab from "./fixtures/TabContainer.hidden-tab.html?raw";

golden({
  name: "S2 TabContainer 2 tabs (HAND FIXTURE, not the real widget)",
  oracle: () => handFixture(twoTabs),
  mirror: () =>
    mirror(
      <TabContainer name="tabEntryDetails">
        <TabPage name="tabTimeSheet" caption="Time Sheet">
          <Text name="txtTimeSheet">Hours this week</Text>
        </TabPage>
        <TabPage name="tabExpenseReport" caption="Expense Report" badge="3">
          <Text name="txtExpenses">Expenses</Text>
        </TabPage>
      </TabContainer>,
    ),
});

golden({
  name: "S2 TabContainer hidden tab (HAND FIXTURE, not the real widget)",
  oracle: () => handFixture(hiddenTab),
  mirror: () =>
    mirror(
      <TabContainer name="tabContainer1" class="tab-lined" defaultPage="tabPage2">
        <TabPage name="tabPage1" caption="Details">
          <Text name="txtDetails">Details body</Text>
        </TabPage>
        <TabPage name="tabPage2" caption="Hidden" visible="false">
          <Text name="txtHidden">Hidden body</Text>
        </TabPage>
        <TabPage name="tabPage3" caption="History">
          <Text name="txtHistory">History body</Text>
        </TabPage>
      </TabContainer>,
    ),
});

describe("TabContainer oracle", () => {
  it("the real TabContainer.js still cannot render outside the Mendix client (why a hand fixture is used)", async () => {
    const tabs = [{ name: "t1", caption: S.text("One"), isDelayed: false, refreshOnShow: false, content: [] }];
    await expect(
      render(<MxTabContainer class="mx-name-tabs" widgetId="p.X.tabs" name="tabs" defaultTab={0} hoistedSelections={[]} tabs={tabs} />),
    ).rejects.toThrow();
  });
});
