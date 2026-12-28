// what the connection says a layout, a Java action and a page are made of, and what the test app has of each
export default async ({ s, w, say, step }) => {
  const q = (n) => s.call("ped_get_schema", { elementTypes: [n] });
  for (const t of ["Pages$Layout", "Pages$WebLayoutContent", "Pages$Placeholder", "Pages$LayoutCall", "Pages$ScrollContainer", "Pages$ScrollContainerRegion", "Pages$DivContainer", "Pages$NavigationTree", "Pages$MenuBar", "Pages$MenuDocumentSource", "Pages$NavigationSource", "Pages$SidebarToggleButton", "Pages$ActionButton", "Pages$StaticImageViewer", "Pages$DynamicText", "Pages$SnippetCallWidget", "Pages$Header", "Pages$Page", "JavaActions$JavaAction", "JavaActions$JavaActionParameter", "CodeActions$TypeParameter", "CodeActions$BasicParameterType", "CodeActions$ParameterizedEntityType", "CodeActions$EntityTypeParameterType", "CodeActions$StringType", "CodeActions$BooleanType"]) await step(`schema ${t}`, () => q(t));
  for (const t of ["Pages$Layout", "JavaActions$JavaAction"]) { const u = await s.model.list(t); say(`${t}: ${u.map((x) => x.$QualifiedName).join(", ")}`); }
  const ls = await s.model.list("Pages$Layout");
  for (const l of ls.slice(0, 40)) if (/Atlas_Default$|Atlas_TopBar$/.test(l.$QualifiedName)) { say(`MODEL ${l.$QualifiedName} ${JSON.stringify(await s.model.get(l.$ID))}`); await step(`read ${l.$QualifiedName}`, () => s.call("ped_read_document", { documentType: "Pages$Layout", documentName: l.$QualifiedName, paths: ["/"], depth: 30 })); }
  for (const j of await s.model.list("JavaActions$JavaAction")) { const u = await s.model.get(j.$ID); if ((u.typeParameters ?? []).length) { say(`MODEL ${j.$QualifiedName} ${JSON.stringify(u)}`); break; } }
  say(`TOOLS ${JSON.stringify(s.tools.filter((t) => /ped_(create|read|update)|compile/.test(t.name)))}`);
};
