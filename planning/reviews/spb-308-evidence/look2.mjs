// the pieces a layout's buttons, a Java call and a page change need, and a first try at changing a page with ped_update_document
import pageset from "./pageset.mjs";
export default async (x) => {
  const { s, w, say, step, V } = x; if (V !== "11.16.1") return pageset(x);
  for (const t of ["Pages$Page", "Pages$MicroflowClientAction", "Pages$MicroflowSettings", "Pages$CallNanoflowClientAction", "Pages$PageClientAction", "Pages$OptionDesignPropertyValue", "Pages$ToggleDesignPropertyValue", "Microflows$JavaActionCallAction", "Microflows$JavaActionParameterMapping", "Microflows$BasicCodeActionParameterValue", "Microflows$EntityTypeCodeActionParameterValue", "Pages$TextBox", "Pages$DynamicText", "Pages$DivContainer"]) await step(`schema ${t}`, () => s.call("ped_get_schema", { elementTypes: [t] }));
  const P = { documentType: "Pages$Page", documentName: "MyFirstModule.Order_Page" };
  say(`PAGES ${(await s.model.list("Pages$Page")).map((x) => x.$QualifiedName).join(", ")}`);
  await step("ped_read page depth 8", () => s.call("ped_read_document", { ...P, paths: ["/"], depth: 8 }));
  await step("pg_read page", () => s.call("pg_read_page", { moduleName: "MyFirstModule", pageName: "Order_Page", depth: 200 }));
  say(`MODELPAGE ${JSON.stringify(await w.unit("Pages$Page", P.documentName))}`);
  const j = await w.unit("JavaActions$JavaAction", "FeedbackModule.ValidateEmail"); say(`JAVA ${JSON.stringify(j)}`);
  say(`HANDLERS ${s.names.includes("query_handlers") ? await s.call("query_handlers", { operation: "list" }) : "none"}`);
  await pageset(x);
};
