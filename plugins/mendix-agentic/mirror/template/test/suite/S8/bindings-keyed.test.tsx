/**
 * Gate 3 R8 — data-source bindings are keyed by widget AND property; the cases are in
 * ./bindings-keyed.cases.tsx. They render through the golden harness and the component library, which
 * read the app's build, so on an app that has not been built they are one NOT RUN test (../S4/build.ts).
 */
import { casesWhenBuilt } from "../S4/build.ts";

await casesWhenBuilt("R8: bindings keyed by widget and property", () => import("./bindings-keyed.cases.tsx"));
