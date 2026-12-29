// 11.12.2, whose connection writes wait for a save: after a connection write, after a model service change, with nothing unsaved
export default async ({ w, ui, say, change, flow, git, disk, save, F, G }) => {
  if (!/SUB_Number_Double/.test(ui("look"))) ui("go:SUB_Number_Double");
  await w.documentation("Microflows$Microflow", G, "spb301-conn"); await disk("spb301-conn", 8, "connection write, before a save"); save(); await disk("spb301-conn", 5, "after it");
  save(); await flow("$Number * 3"); await disk("$Number * 3", 8); save(); ui("asks"); ui("look");
};
