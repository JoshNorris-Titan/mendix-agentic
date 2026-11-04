/**
 * S2 matrix — ListView ×{items, empty, clickable}, plus paging (load more) and an attribute-bound
 * template that resolves per item (each item is its own object scope and id scope).
 *
 * Oracle: the real ListView.js with a stub ListValue (stubs.ts), an item template ListWidgetValue,
 * `pageSize` as compiled (10 is the most common), and a ListActionValue for onClick. Its texts
 * come from the real client's translate(), loaded with the project's system texts (env.tsx).
 */
import { FormGroup as MxFormGroup } from "mendix/widgets/web/FormGroup";
import { ListView as MxListView } from "mendix/widgets/web/ListView";
import { Text as MxText } from "mendix/widgets/web/Text";
import { TextBox as MxTextBox } from "mendix/widgets/web/TextBox";
import { ListView, Text, TextBox } from "../../src/components/index.ts";
import type { AttributeRequest } from "../../src/context.ts";
import { golden } from "../golden/harness.ts";
import * as S from "../golden/stubs.ts";
import { mirror, wid } from "./env.tsx";

const rowTemplate = () => S.listWidget(() => <MxText class="mx-name-txtRow" renderMode="span" caption={S.text("Week")} />);

golden({
  name: "S2 ListView items",
  oracle: () => <MxListView class="mx-name-lvWeeks listview-lined" listValue={S.listValue(S.objectItems(3))} itemTemplate={rowTemplate()} pageSize={10} />,
  mirror: () => (
    <ListView name="lvWeeks" class="listview-lined" items={[{}, {}, {}]}>
      <Text name="txtRow">Week</Text>
    </ListView>
  ),
});

golden({
  name: "S2 ListView empty",
  oracle: () => <MxListView class="mx-name-lvRejectedEntries" listValue={S.listValue([])} itemTemplate={rowTemplate()} pageSize={10} />,
  mirror: () => (
    <ListView name="lvRejectedEntries" items={[]}>
      <Text name="txtRow">Week</Text>
    </ListView>
  ),
});

golden({
  name: "S2 ListView clickable",
  oracle: () => (
    <MxListView class="mx-name-lstSubmitProjects" listValue={S.listValue(S.objectItems(2))} itemTemplate={rowTemplate()} onClick={S.listAction()} pageSize={10} />
  ),
  mirror: () => (
    <ListView name="lstSubmitProjects" items={[{}, {}]} clickAction={{ $Type: "Pages$CallNanoflowClientAction" }}>
      <Text name="txtRow">Week</Text>
    </ListView>
  ),
});

golden({
  name: "S2 ListView more items than a page (load more)",
  oracle: () => (
    <MxListView
      class="mx-name-lvLineItems"
      listValue={S.listValue(S.objectItems(2), { limit: 2, totalCount: 5, hasMoreItems: true })}
      itemTemplate={rowTemplate()}
      pageSize={2}
    />
  ),
  mirror: () => (
    <ListView name="lvLineItems" items={[{}, {}, {}, {}, {}]} pageSize={2}>
      <Text name="txtRow">Week</Text>
    </ListView>
  ),
});

// Per-item data: the template's TextBox resolves against each item, and its element id is
// scoped by the item index (the mirror's deterministic ids; see universal.ts).
const LINES = [{ name: "Hotel" }, { name: "Taxi" }];
golden({
  name: "S2 ListView template bound per item",
  oracle: () => (
    <MxListView
      class="mx-name-lvLines"
      listValue={S.listValue(S.objectItems(2))}
      itemTemplate={S.listWidget((item) => {
        const index = Number(item.id) - 1;
        const id = `${wid("txtLineItemName")}_${index}`;
        return (
          <MxFormGroup
            {...S.formGroupProps({ orientation: "vertical" })}
            class="mx-name-txtLineItemName mx-textbox"
            control={[<MxTextBox key="c" {...S.textBoxProps(S.editable(LINES[index]!.name), { id, maxLength: 200 })} />]}
          />
        );
      })}
      pageSize={10}
    />
  ),
  mirror: () =>
    mirror(
      <ListView name="lvLines" items={LINES}>
        <TextBox name="txtLineItemName" attribute="Shop.OrderLine.Name" />
      </ListView>,
      {
        data: {
          attributes: {
            "Shop.OrderLine.Name": (req: AttributeRequest) => {
              const line = req.scope?.object as { name: string };
              return { value: line.name, displayValue: line.name, maxLength: 200 };
            },
          },
        },
      },
    ),
});
