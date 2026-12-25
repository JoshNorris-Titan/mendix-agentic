export default async ({ s, w, ui, say, change, disk, has, wait, F, G }) => {
  ui("look");
  await change("spb301-closed"); await disk("spb301-closed", 8, "model service, document closed"); ui("look");
  await w.documentation("Microflows$Microflow", G, "spb301-conn"); await disk("spb301-conn", 8, "connection, document closed"); ui("look");
  ui("menus"); ui("go:SUB_Number_Double");
  await change("spb301-open"); await disk("spb301-open", 10, "model service, document open in front"); ui("look");
  ui("dump");
};
